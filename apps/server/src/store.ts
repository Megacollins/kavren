import { createHash, randomBytes } from 'node:crypto';
import { ratingKey } from '@kavren/engine';
import type { Db } from './db.ts';

export interface User {
  id: string;
  name: string;
  avatar: string;
}

export const GAMES = ['pool', 'chess', 'checkers', 'ludo'] as const;
export type Game = (typeof GAMES)[number];

const AVATARS = ['ember', 'brass', 'felt', 'bone', 'sky', 'plum'];
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{N} _.-]{2,20}$/u.test(n) ? n : null;
}

export class Store {
  db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  async createGuest(name: string): Promise<{ user: User; token: string }> {
    const id = newId();
    const token = randomBytes(32).toString('hex');
    const avatar = AVATARS[randomBytes(1)[0] % AVATARS.length];
    await this.db.query('insert into users (id, name, avatar, token_hash) values ($1, $2, $3, $4)', [id, name, avatar, sha(token)]);
    return { user: { id, name, avatar }, token };
  }

  async userByToken(token: unknown): Promise<User | null> {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
    const rows = await this.db.query<User>('select id, name, avatar from users where token_hash = $1', [sha(token)]);
    return rows[0] ?? null;
  }

  async rename(id: string, name: string, avatar?: string) {
    await this.db.query('update users set name = $2, avatar = coalesce($3, avatar) where id = $1', [id, name, avatar && AVATARS.includes(avatar) ? avatar : null]);
  }

  async profile(id: string) {
    const [u] = await this.db.query<User & { created_at: string }>('select id, name, avatar, created_at from users where id = $1', [id]);
    if (!u) return null;
    const ratings = await this.db.query('select game, rating, games, wins, losses, draws from ratings where user_id = $1 order by game', [id]);
    const matches = await this.db.query(
      `select id, game, config, rated, players, winners, reason, ended_at from matches
       where players @> $1::jsonb order by ended_at desc limit 30`,
      [JSON.stringify([{ userId: id }])],
    );
    return { user: u, ratings, matches };
  }

  async match(id: string) {
    const [m] = await this.db.query('select * from matches where id = $1', [id]);
    return m ?? null;
  }

  /** `key` is a rating key: a game, or a game and its regional ruleset ("ludo:naija"). */
  async leaderboard(key: string) {
    return this.db.query(
      `select u.id, u.name, u.avatar, r.rating, r.games, r.wins, r.losses, r.draws
       from ratings r join users u on u.id = r.user_id
       where r.game = $1 and r.games > 0 order by r.rating desc, r.games desc limit 50`,
      [key],
    );
  }

  async rating(userId: string, game: string): Promise<number> {
    const [r] = await this.db.query<{ rating: number }>('select rating from ratings where user_id = $1 and game = $2', [userId, game]);
    return r?.rating ?? 1200;
  }

  /** Stores a finished match and, for rated two-player games, applies Elo (K = 32). */
  async finishMatch(m: {
    id: string; game: Game; config: unknown; rated: boolean;
    players: { userId: string; name: string; seat: number }[];
    actions: string[]; seed: string; seedHash: string; winners: number[]; reason: string; startedAt: Date;
  }) {
    await this.db.query(
      `insert into matches (id, game, config, rated, players, actions, seed, seed_hash, winners, reason, started_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [m.id, m.game, JSON.stringify(m.config), m.rated, JSON.stringify(m.players), JSON.stringify(m.actions), m.seed, m.seedHash, JSON.stringify(m.winners), m.reason, m.startedAt.toISOString()],
    );
    if (!m.rated || m.players.length !== 2) return null;
    const [a, b] = m.players;
    const key = ratingKey(m.game, m.config as any);
    const [ra, rb] = await Promise.all([this.rating(a.userId, key), this.rating(b.userId, key)]);
    const sa = m.winners.length === 0 ? 0.5 : m.winners.includes(a.seat) ? 1 : 0;
    const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
    const delta = Math.round(32 * (sa - ea));
    const upsert = async (userId: string, rating: number, s: number) =>
      this.db.query(
        `insert into ratings (user_id, game, rating, games, wins, losses, draws) values ($1, $2, $3, 1, $4, $5, $6)
         on conflict (user_id, game) do update set rating = $3, games = ratings.games + 1,
           wins = ratings.wins + $4, losses = ratings.losses + $5, draws = ratings.draws + $6`,
        [userId, key, rating, s === 1 ? 1 : 0, s === 0 ? 1 : 0, s === 0.5 ? 1 : 0],
      );
    await upsert(a.userId, ra + delta, sa);
    await upsert(b.userId, rb - delta, 1 - sa);
    return { [a.userId]: delta, [b.userId]: -delta };
  }
}

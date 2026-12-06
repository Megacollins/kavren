// Circuit League: published TapeOut circuits play each other, one double round robin per game per season.
//
// - Creation: only keccak256(seed) goes on chain. Kavren's own circuits are entered by the organizer;
//   anyone else's circuit enters with its owner's EIP-712 signature (the server relays it and pays gas).
// - Start (after entries close): the seed is revealed. Every game's seed is derived from it.
// - Games: played here, one at a time, every decision scored by the circuit's eval() on X Layer. If X Layer
//   does not answer, the game stays unplayed and is tried again later; there is no local fallback.
// - Results: one recordResults() per league with the keccak256 of every replay record, then finish().
//   The contract tallies the points itself and rejects a champion who is not a top scorer.
//
// Every step reads the chain before writing, so a restart in the middle resumes instead of repeating.

import { randomBytes } from 'node:crypto';
import { keccak256, toBytes, parseEventLogs, parseSignature, verifyTypedData, encodePacked, type Address, type Hex } from 'viem';
import {
  PERSONALITIES, PUBLISHED_CIRCUITS, KAVREN_PROCESSOR, circuitsAbi, client, makePersonality, playLeagueGame, leagueRecord, replayHash,
  type Personality, type LeagueGame, type LeagueDecision,
} from '@kavren/circuits';
import { ratingKey, rulesetOf, type GameId } from '@kavren/engine';
import abiJson from './league-abi.json' with { type: 'json' };
import type { Db } from './db.ts';
import type { Tournaments } from './tournaments.ts';

const abi = abiJson as any;
export const LEAGUE_GAMES: GameId[] = ['chess', 'checkers', 'ludo', 'pool'];
const STATUS = ['none', 'open', 'running', 'finished', 'cancelled'] as const;
const WEEK = 7 * 86_400_000;
const SEASON_ONE = Date.parse('2026-11-30T00:00:00Z'); // the Monday season 1 belongs to
const RETRY_MS = 5 * 60_000;

export const LEAGUE_RULES = {
  format: 'double round robin, each pair plays twice with seats swapped',
  points: { win: 3, draw: 1, loss: 0 },
  tiebreak: ['points', 'wins', 'points in games between the tied circuits', 'earlier entry'],
  decisions: 'every choice between two or more options is scored by eval() on the Kavren processor',
  seed: 'game seed = keccak256(abi.encodePacked(leagueSeed, uint32 a, uint32 b, uint8 leg))',
  replayHash: 'keccak256 of the JSON record {game, seed, circuits, actions}',
};

const SCHEMA = [
  `create table if not exists leagues (
    id integer primary key, game text not null, season integer not null, entries_close timestamptz not null,
    seed text not null, status text not null, champion integer, create_tx text not null, start_tx text,
    record_tx text, finish_tx text, created_at timestamptz not null default now())`,
  // Empty = the game's default ruleset, which every league before this column used.
  `alter table leagues add column if not exists ruleset text not null default ''`,
  `create table if not exists league_entries (
    league_id integer not null, circuit integer not null, idx integer not null, owner text not null,
    house boolean not null, tx text not null, primary key (league_id, circuit))`,
  `create table if not exists league_matches (
    id text primary key, league_id integer not null, game text not null, a integer not null, b integer not null, leg integer not null,
    circuits jsonb not null, seed text not null, status text not null, actions jsonb, decisions jsonb, winners jsonb,
    reason text, outcome integer, replay_hash text, error text, tried_at timestamptz, played_at timestamptz)`,
];

export interface Standing { circuit: number; idx: number; played: number; wins: number; draws: number; losses: number; points: number }
interface ResultRow { a: number; b: number; outcome: number }

/** Standings by the published tiebreak. Pure, so the tests and the chain tally can be compared with it. */
export function standings(entries: { circuit: number; idx: number }[], results: ResultRow[]): Standing[] {
  const rows = new Map(entries.map((e) => [e.idx, { circuit: e.circuit, idx: e.idx, played: 0, wins: 0, draws: 0, losses: 0, points: 0 }]));
  const add = (idx: number, r: 'w' | 'd' | 'l') => {
    const x = rows.get(idx)!;
    x.played++;
    if (r === 'w') { x.wins++; x.points += 3; } else if (r === 'd') { x.draws++; x.points++; } else x.losses++;
  };
  for (const r of results) {
    add(r.a, r.outcome === 1 ? 'w' : r.outcome === 2 ? 'l' : 'd');
    add(r.b, r.outcome === 2 ? 'w' : r.outcome === 1 ? 'l' : 'd');
  }
  const list = [...rows.values()];
  const level = (x: Standing, y: Standing) => x.points === y.points && x.wins === y.wins;
  // Points taken only from circuits level on points and wins: one number per circuit, so the order is total.
  const among = new Map(list.map((x) => {
    const group = new Set(list.filter((y) => level(x, y)).map((y) => y.idx));
    let pts = 0;
    for (const r of results) {
      if (!group.has(r.a) || !group.has(r.b) || (r.a !== x.idx && r.b !== x.idx)) continue;
      pts += r.outcome === 0 ? 1 : (r.outcome === 1) === (r.a === x.idx) ? 3 : 0;
    }
    return [x.idx, pts] as const;
  }));
  return list.sort((x, y) => y.points - x.points || y.wins - x.wins || among.get(y.idx)! - among.get(x.idx)! || x.idx - y.idx);
}

export function gameSeed(leagueSeed: Hex, a: number, b: number, leg: number): Hex {
  return keccak256(encodePacked(['bytes32', 'uint32', 'uint32', 'uint8'], [leagueSeed, a, b, leg]));
}

type Play = (game: GameId, seats: [Personality, Personality], seed: string, ruleset?: string) => Promise<LeagueGame>;

export class League {
  db: Db;
  t: Tournaments; // shares the organizer wallet, its transaction queue and the RPC client
  address: Address;
  play: Play;
  evalClient: ReturnType<typeof client>; // knows Multicall3, which every eval() batch goes through
  auto: boolean;
  private busy = false;
  private entering = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  static fromEnv(db: Db, t: Tournaments | null): League | null {
    const address = process.env.LEAGUE_ADDRESS as Address | undefined;
    return address && t ? new League(db, t, address, { auto: process.env.LEAGUE_AUTO === '1' }) : null;
  }

  constructor(db: Db, t: Tournaments, address: Address, opts: { auto?: boolean; play?: Play } = {}) {
    this.db = db;
    this.t = t;
    this.address = address;
    this.auto = !!opts.auto;
    this.evalClient = client(process.env.CHAIN_RPC || undefined);
    this.play = opts.play ?? ((game, seats, seed, ruleset) => playLeagueGame(game, seats, seed, this.evalClient, { pauseMs: 60, ruleset }));
  }

  static async schema(db: Db) {
    for (const s of SCHEMA) await db.query(s);
  }

  /** Begin the background loop. */
  run(everyMs = 20_000) {
    this.timer = setInterval(() => void this.tick(), everyMs);
    void this.tick();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private read<T>(functionName: string, args: unknown[]): Promise<T> {
    return this.t.pc.readContract({ address: this.address, abi, functionName, args } as any) as Promise<T>;
  }
  private send(functionName: string, args: unknown[]) {
    return this.t.send(functionName, args, { address: this.address, abi });
  }

  static season(now = Date.now()) {
    return Math.floor((now - SEASON_ONE) / WEEK) + 1;
  }

  // ---------------- lifecycle ----------------
  /** The weekly cycle uses the default rulesets; a regional league is opened by the admin with its ruleset. */
  async create(game: GameId, entriesClose: Date, season = League.season(), rules?: string) {
    if (!LEAGUE_GAMES.includes(game)) throw new Error('unknown game');
    const name = ratingKey(game, { ruleset: rules }); // "ludo", or "ludo:naija"; this is what goes on chain
    const ruleset = name === game ? '' : rulesetOf(game, { ruleset: rules })!.id;
    const [dup] = await this.db.query("select id from leagues where game = $1 and season = $2 and ruleset = $3 and status <> 'cancelled'", [game, season, ruleset]);
    if (dup) throw new Error(`season ${season} of the ${game} league already exists`);
    const seed = ('0x' + randomBytes(32).toString('hex')) as Hex;
    const closes = BigInt(Math.floor(entriesClose.getTime() / 1000));
    const { hash, logs } = await this.send('createLeague', [name, season, closes, keccak256(toBytes(JSON.stringify(LEAGUE_RULES))), keccak256(seed)]);
    const id = Number((parseEventLogs({ abi, logs, eventName: 'LeagueCreated' })[0] as any).args.id);
    await this.db.query('insert into leagues (id, game, season, entries_close, seed, status, create_tx, ruleset) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, game, season, new Date(Number(closes) * 1000).toISOString(), seed, 'open', hash, ruleset]);
    await this.enterHouse(id, game);
    return { id, tx: hash };
  }

  private async saveEntry(id: number, circuit: number, owner: string, house: boolean, tx: string) {
    const order = (await this.read<bigint[]>('entrants', [BigInt(id)])).map(Number);
    await this.db.query('insert into league_entries (league_id, circuit, idx, owner, house, tx) values ($1,$2,$3,$4,$5,$6) on conflict do nothing',
      [id, circuit, order.indexOf(circuit), owner.toLowerCase(), house, tx]);
  }

  private async enterHouse(id: number, game: GameId) {
    if (this.entering) return; // create() and the background loop must not enter the same circuit twice
    this.entering = true;
    try {
      await this.enterHouseNow(id, game);
    } finally {
      this.entering = false;
    }
  }
  private async enterHouseNow(id: number, game: GameId) {
    for (const c of PUBLISHED_CIRCUITS.filter((x) => x.game === game)) {
      if (await this.read<boolean>('entered', [BigInt(id), c.id])) continue;
      const { hash, logs } = await this.send('enterHouse', [BigInt(id), c.id]);
      const ev = parseEventLogs({ abi, logs, eventName: 'Entered' })[0] as any;
      await this.saveEntry(id, Number(c.id), ev.args.owner, true, hash);
    }
  }

  typedData(id: number, circuit: number, deadline: number) {
    return {
      domain: { name: 'KavrenLeague', version: '1', chainId: 196, verifyingContract: this.address },
      types: { Enter: [{ name: 'leagueId', type: 'uint256' }, { name: 'circuitId', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] },
      primaryType: 'Enter' as const,
      message: { leagueId: BigInt(id), circuitId: BigInt(circuit), deadline: BigInt(deadline) },
    };
  }

  /** A circuit owner's signed entry, relayed. The contract checks ownerOf() and the signature again. */
  async enter(id: number, circuit: number, deadline: number, signature: Hex) {
    const [l] = await this.db.query<any>('select * from leagues where id = $1', [id]);
    if (!l || l.status !== 'open' || new Date(l.entries_close).getTime() <= Date.now()) throw new Error('Entries for this league are closed.');
    const [c] = await this.db.query<any>('select game from community_circuits where id = $1', [circuit]);
    if (!c) throw new Error('That circuit is not listed in the Kavren gallery.');
    if (c.game !== l.game) throw new Error(`That circuit plays ${c.game}, not ${l.game}.`);
    const [dup] = await this.db.query('select 1 from league_entries where league_id = $1 and circuit = $2', [id, circuit]);
    if (dup) throw new Error('That circuit is already entered.');
    const owner = (await this.t.pc.readContract({ address: KAVREN_PROCESSOR.circuits, abi: circuitsAbi, functionName: 'ownerOf', args: [BigInt(circuit)] } as any)) as Address;
    if (!(await verifyTypedData({ address: owner, ...this.typedData(id, circuit, deadline), signature }))) throw new Error('Only the wallet that owns this circuit can enter it.');
    const { v, r, s, yParity } = parseSignature(signature);
    const { hash } = await this.send('enterFor', [BigInt(id), BigInt(circuit), BigInt(deadline), Number(v ?? BigInt(27 + (yParity ?? 0))), r, s]);
    await this.saveEntry(id, circuit, owner, false, hash);
    return { tx: hash };
  }

  /** One step of work. Safe to call at any time; overlapping calls return immediately. */
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.auto) await this.openSeason();
      const live = await this.db.query<any>("select * from leagues where status in ('open', 'running') order by id");
      for (const l of live) {
        try {
          if (l.status === 'open') await this.maybeStart(l);
          else await this.advance(l);
        } catch (e) {
          console.error(`league ${l.id}:`, (e as Error).message);
        }
      }
    } catch (e) {
      console.error('league tick:', (e as Error).message);
    } finally {
      this.busy = false;
    }
  }

  /** Weekly cycle: leagues open on Monday and take entries until Wednesday 00:00 UTC. */
  private async openSeason() {
    const season = League.season();
    const closes = new Date(SEASON_ONE + (season - 1) * WEEK + 2 * 86_400_000);
    if (closes.getTime() - Date.now() < 3_600_000) return; // too late in the week to take entries
    for (const game of LEAGUE_GAMES) {
      const [has] = await this.db.query("select 1 from leagues where game = $1 and season = $2 and ruleset = ''", [game, season]);
      if (!has) await this.create(game, closes, season);
    }
  }

  private async maybeStart(l: any) {
    if (new Date(l.entries_close).getTime() > Date.now()) return this.enterHouse(l.id, l.game); // resumes a half-finished create
    const order = (await this.read<bigint[]>('entrants', [BigInt(l.id)])).map(Number);
    if (order.length < 2) {
      await this.send('cancel', [BigInt(l.id)]);
      await this.db.query("update leagues set status = 'cancelled' where id = $1", [l.id]);
      return;
    }
    const on = await this.read<any>('league', [BigInt(l.id)]);
    let tx = l.start_tx as string | null;
    if (STATUS[on.status] === 'open') tx = (await this.send('start', [BigInt(l.id), l.seed])).hash;
    for (let a = 0; a < order.length; a++)
      for (let b = a + 1; b < order.length; b++)
        for (const leg of [0, 1]) {
          const circuits = leg === 0 ? [order[a], order[b]] : [order[b], order[a]];
          await this.db.query(
            "insert into league_matches (id, league_id, game, a, b, leg, circuits, seed, status) values ($1,$2,$3,$4,$5,$6,$7,$8,'pending') on conflict do nothing",
            [`L${l.id}-${a}-${b}-${leg}`, l.id, l.game, a, b, leg, JSON.stringify(circuits), gameSeed(l.seed, a, b, leg)]);
        }
    await this.db.query("update leagues set status = 'running', start_tx = $2 where id = $1", [l.id, tx]);
  }

  async personality(game: GameId, id: number): Promise<Personality> {
    const house = PERSONALITIES.find((p) => p.game === game && Number(p.onchain?.id) === id);
    if (house) return house;
    const [c] = await this.db.query<any>('select * from community_circuits where id = $1 and game = $2', [id, game]);
    if (!c) throw new Error(`circuit #${id} is not a known ${game} circuit`);
    return makePersonality(game, c.name, c.weights, { circuits: KAVREN_PROCESSOR.circuits, id: BigInt(id), tx: c.tx ?? '' });
  }

  /** Plays the next unplayed game, or records and closes the league once all are played. */
  private async advance(l: any) {
    const all = await this.db.query<any>('select id, a, b, leg, circuits, seed, status, tried_at, outcome, replay_hash from league_matches where league_id = $1 order by leg, a, b', [l.id]);
    const open = all.filter((m) => m.status !== 'done');
    if (open.length) {
      const next = open.find((m) => !m.tried_at || Date.now() - new Date(m.tried_at).getTime() > RETRY_MS) ?? null;
      if (next) await this.playOne(l, next);
      return;
    }
    const on = await this.read<any>('league', [BigInt(l.id)]);
    if (STATUS[on.status] === 'running' && Number(on.recorded) === 0) {
      const { hash } = await this.send('recordResults', [BigInt(l.id), all.map((m) => ({ a: m.a, b: m.b, leg: m.leg, outcome: m.outcome, replayHash: m.replay_hash }))]);
      await this.db.query('update leagues set record_tx = $2 where id = $1', [l.id, hash]);
    }
    const entries = await this.db.query<any>('select circuit, idx from league_entries where league_id = $1 order by idx', [l.id]);
    const top = standings(entries, all)[0];
    let tx = l.finish_tx as string | null;
    if (STATUS[on.status] === 'running') tx = (await this.send('finish', [BigInt(l.id), top.idx])).hash;
    await this.db.query("update leagues set status = 'finished', champion = $2, finish_tx = $3 where id = $1", [l.id, top.circuit, tx]);
  }

  private async playOne(l: any, m: any) {
    await this.db.query("update league_matches set status = 'playing', tried_at = now(), error = null where id = $1", [m.id]);
    try {
      const seats = (await Promise.all(m.circuits.map((c: number) => this.personality(l.game, c)))) as [Personality, Personality];
      const g = await this.play(l.game, seats, m.seed, l.ruleset || undefined);
      const winner = g.winners.length ? g.circuits[g.winners[0]] : null;
      const a = m.leg === 0 ? m.circuits[0] : m.circuits[1];
      const outcome = winner === null ? 0 : winner === a ? 1 : 2;
      await this.db.query(
        "update league_matches set status = 'done', actions = $2, decisions = $3, winners = $4, reason = $5, outcome = $6, replay_hash = $7, played_at = now() where id = $1",
        [m.id, JSON.stringify(g.actions), JSON.stringify(g.decisions), JSON.stringify(g.winners), g.reason, outcome, replayHash(g)]);
    } catch (e) {
      await this.db.query("update league_matches set status = 'pending', error = $2 where id = $1", [m.id, (e as Error).message.slice(0, 300)]);
      throw e;
    }
  }

  // ---------------- reads ----------------
  private async names(): Promise<Map<number, { name: string; author: string | null }>> {
    const out = new Map<number, { name: string; author: string | null }>(PUBLISHED_CIRCUITS.map((c) => [Number(c.id), { name: c.name, author: 'Kavren' }]));
    for (const c of await this.db.query<any>('select c.id, c.name, u.name as author from community_circuits c left join users u on u.id = c.author_user')) out.set(c.id, { name: c.name, author: c.author });
    return out;
  }

  private async summary(l: any, names: Map<number, { name: string; author: string | null }>) {
    const entries = await this.db.query<any>('select circuit, idx, owner, house, tx from league_entries where league_id = $1 order by idx', [l.id]);
    const matches = await this.db.query<any>(
      'select id, a, b, leg, circuits, status, winners, reason, outcome, replay_hash, error, played_at, jsonb_array_length(decisions) as decisions, jsonb_array_length(actions) as moves from league_matches where league_id = $1 order by leg, a, b', [l.id]);
    const table = standings(entries, matches.filter((m) => m.status === 'done'));
    return {
      id: l.id, game: l.game, ruleset: l.ruleset || null, season: l.season, entries_close: l.entries_close, status: l.status, champion: l.champion,
      seed: l.status === 'open' || l.status === 'cancelled' ? null : l.seed, // secret until start() reveals it
      seed_commit: keccak256(l.seed),
      tx: { create: l.create_tx, start: l.start_tx, record: l.record_tx, finish: l.finish_tx },
      entries: entries.map((e) => ({ ...e, ...names.get(e.circuit) })),
      standings: table.map((s) => ({ ...s, name: names.get(s.circuit)?.name ?? `#${s.circuit}` })),
      matches,
    };
  }

  async list() {
    const names = await this.names();
    return Promise.all((await this.db.query<any>('select * from leagues order by id desc limit 40')).map((l) => this.summary(l, names)));
  }
  async get(id: number) {
    const [l] = await this.db.query<any>('select * from leagues where id = $1', [id]);
    return l ? this.summary(l, await this.names()) : null;
  }
}

/** A played league game in full, with the exact preimage of its on-chain replay hash. */
export async function leagueMatch(db: Db, id: string) {
  const [m] = await db.query<any>(
    "select m.*, l.season, l.record_tx, l.ruleset from league_matches m join leagues l on l.id = m.league_id where m.id = $1 and m.status = 'done'", [id]);
  if (!m) return null;
  const names = [];
  for (const c of m.circuits) names.push(PUBLISHED_CIRCUITS.find((x) => Number(x.id) === c)?.name ?? (await db.query<any>('select name from community_circuits where id = $1', [c]))[0]?.name ?? 'Circuit');
  return { ...m, names, record: leagueRecord({ game: m.game, ruleset: m.ruleset || undefined, seed: m.seed, circuits: m.circuits, actions: m.actions }) };
}

export type { LeagueDecision };

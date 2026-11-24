// Tournaments: the on-chain record lives in KavrenTournaments on X Layer; this module runs them.
//
// - Creation: a random bracket seed is generated and only its keccak256 goes on chain, before anyone
//   registers. The seed is revealed by start(), and the bracket order is derived from it (deterministic
//   Fisher-Yates over the on-chain roster), so the organizer cannot arrange pairings after seeing entries.
// - Registration: the player signs an EIP-712 message in their wallet; the server relays registerFor()
//   and pays the gas. Players never need OKB.
// - Matches: rooms with reserved seats. Each result is posted with recordMatch() and the keccak256 of the
//   match record preimage served at /api/tournaments/:id/records/:round/:index, which anyone can replay.
// - Draws are replayed; a no-show loses after NO_SHOW_MS.
//
// Configuration (all three required, otherwise tournaments are disabled):
//   TOURNAMENTS_ADDRESS, ORGANIZER_KEY (0x-prefixed; never logged), CHAIN_RPC (default X Layer mainnet).

import { createPublicClient, createWalletClient, http, keccak256, toBytes, parseEventLogs, parseSignature, verifyTypedData, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { randomBytes } from 'node:crypto';
import abiJson from './tournaments-abi.json' with { type: 'json' };
import type { Db } from './db.ts';
import type { Lobby, Room } from './rooms.ts';
import type { Game, User } from './store.ts';
import { GAMES } from './store.ts';

const abi = abiJson as any;
const KAVREN_TRANSISTORS = '0xcbc0cedc1804a4949cec62106845f15148c20457' as Address;
const nandAbi = [
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'safeTransferFrom', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'bytes' }], outputs: [] },
] as const;
const STATUS = ['none', 'open', 'running', 'finished', 'cancelled'] as const;

export interface BracketMatch {
  round: number; // 1-based
  index: number;
  a: string | null; // wallet address
  b: string | null;
  winner: string | null;
  bye: boolean;
  room: string | null;
  matchId: string | null;
  reason: string | null;
  recordHash: Hex | null;
  tx: Hex | null;
  attempts: number;
}

const SCHEMA = [
  `create table if not exists tournaments (
    id integer primary key, game text not null, name text not null, max_players integer not null,
    registration_ends timestamptz not null, seed text not null, status text not null,
    bracket jsonb, create_tx text not null, start_tx text, created_at timestamptz not null default now())`,
  `create table if not exists registrations (
    tournament_id integer not null, user_id text not null references users(id), address text not null,
    tx text not null, created_at timestamptz not null default now(),
    primary key (tournament_id, user_id), unique (tournament_id, address))`,
  `create table if not exists tournament_records (
    tournament_id integer not null, round integer not null, idx integer not null, preimage text not null,
    primary key (tournament_id, round, idx))`,
];

export class Tournaments {
  db: Db;
  lobby: Lobby;
  address: Address;
  chainId = 196;
  pc: ReturnType<typeof createPublicClient>;
  wc: ReturnType<typeof createWalletClient>;
  organizer: Address;
  private queue: Promise<unknown> = Promise.resolve();

  static fromEnv(db: Db, lobby: Lobby): Tournaments | null {
    const address = process.env.TOURNAMENTS_ADDRESS as Address | undefined;
    const key = process.env.ORGANIZER_KEY as Hex | undefined;
    if (!address || !key) return null;
    return new Tournaments(db, lobby, address, key, process.env.CHAIN_RPC ?? 'https://rpc.xlayer.tech');
  }

  constructor(db: Db, lobby: Lobby, address: Address, key: Hex, rpc: string) {
    this.db = db;
    this.lobby = lobby;
    this.address = address;
    const account = privateKeyToAccount(key);
    this.organizer = account.address;
    const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [rpc] } } } as const;
    this.pc = createPublicClient({ chain, transport: http(rpc, { timeout: 20_000 }), pollingInterval: 1_000 });
    this.wc = createWalletClient({ account, chain, transport: http(rpc, { timeout: 20_000 }) });
    lobby.onEnd = (room) => {
      if (room.meta) this.matchEnded(room).catch((e) => console.error('tournament match end failed', e));
    };
  }

  async init() {
    for (const s of SCHEMA) await this.db.query(s);
  }

  /** Organizer transactions go out one at a time (simple nonce safety). */
  private send(functionName: string, args: unknown[], target: { address: Address; abi: any } = { address: this.address, abi }): Promise<{ hash: Hex; logs: any[] }> {
    const run = async () => {
      const hash = await this.wc.writeContract({ address: target.address, abi: target.abi, functionName, args, chain: this.wc.chain, account: this.wc.account! } as any);
      const r = await this.pc.waitForTransactionReceipt({ hash });
      if (r.status !== 'success') throw new Error(`${functionName} reverted (${hash})`);
      return { hash, logs: r.logs };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private read<T>(functionName: string, args: unknown[]): Promise<T> {
    return this.pc.readContract({ address: this.address, abi, functionName, args } as any) as Promise<T>;
  }

  // ---------------- organizer actions ----------------
  async create(game: Game, name: string, maxPlayers: number, hours: number) {
    if (!(GAMES as readonly string[]).includes(game)) throw new Error('unknown game');
    const seed = ('0x' + randomBytes(32).toString('hex')) as Hex;
    const ends = BigInt(Math.floor(Date.now() / 1000) + Math.round(hours * 3600));
    const rules = keccak256(toBytes(JSON.stringify({ game, format: 'single elimination', draws: 'replayed', noShowMinutes: 10, clocks: 'standard Kavren online clocks' })));
    const { hash, logs } = await this.send('createTournament', [game, name, maxPlayers, ends, rules, keccak256(seed)]);
    const ev = parseEventLogs({ abi, logs, eventName: 'TournamentCreated' })[0] as any;
    const id = Number(ev.args.id);
    await this.db.query(
      'insert into tournaments (id, game, name, max_players, registration_ends, seed, status, create_tx) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, game, name, maxPlayers, new Date(Number(ends) * 1000).toISOString(), seed, 'open', hash],
    );
    return { id, tx: hash };
  }

  /** Recovery: re-create the server's record of an on-chain tournament from its secret seed.
   *  The seed is accepted only if keccak256(seed) equals the commitment stored on chain. */
  async importFromChain(id: number, seed: Hex, createTx: Hex) {
    const t = await this.read<any>('tournament', [BigInt(id)]);
    if (Number(t.status) === 0) throw new Error('no such tournament on chain');
    if (keccak256(seed) !== t.bracketCommit) throw new Error('seed does not match the on-chain commitment');
    const status = STATUS[Number(t.status)];
    await this.db.query(
      `insert into tournaments (id, game, name, max_players, registration_ends, seed, status, create_tx)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do nothing`,
      [id, t.game, t.name, Number(t.maxPlayers), new Date(Number(t.registrationEnds) * 1000).toISOString(), seed, status, createTx],
    );
    return { id, status, name: t.name };
  }

  async start(id: number) {
    const [t] = await this.db.query<any>('select * from tournaments where id = $1', [id]);
    if (!t || t.status !== 'open') throw new Error('tournament is not open');
    const { hash } = await this.send('start', [BigInt(id), t.seed]);
    const roster = (await this.read<Address[]>('roster', [BigInt(id)])).map((a) => a.toLowerCase());
    const bracket = buildBracket(roster, t.seed);
    await this.db.query("update tournaments set status = 'running', start_tx = $2, bracket = $3 where id = $1", [id, hash, JSON.stringify(bracket)]);
    await this.advance(id);
    return { tx: hash, bracket };
  }

  // ---------------- transistor faucet (Circuit Studio) ----------------
  /** NAND transistors the organizer holds on the Kavren processor, available to give to players. */
  async faucetBalance(): Promise<bigint> {
    return this.pc.readContract({ address: KAVREN_TRANSISTORS, abi: nandAbi, functionName: 'balanceOf', args: [this.organizer, 0n] } as any) as Promise<bigint>;
  }

  /** Gives a player enough NAND to tape out one Studio circuit (one claim per user per day). */
  async giveTransistors(user: User, to: Address, amount: number) {
    if (!Number.isInteger(amount) || amount < 1 || amount > 400) throw new Error('amount must be 1-400 gates');
    await this.db.query('create table if not exists faucet_claims (user_id text not null, address text not null, amount integer not null, tx text not null, created_at timestamptz not null default now())');
    const [recent] = await this.db.query<any>("select 1 from faucet_claims where user_id = $1 and created_at > now() - interval '1 day'", [user.id]);
    if (recent) throw new Error('One transistor gift per day. Try again tomorrow.');
    const have = await this.faucetBalance();
    if (have < BigInt(amount)) throw new Error('The Kavren transistor faucet is empty right now. You can mint your own (0.01 BEM per mint).');
    const { hash } = await this.send('safeTransferFrom', [this.organizer, to, 0n, BigInt(amount), '0x'], { address: KAVREN_TRANSISTORS, abi: nandAbi });
    await this.db.query('insert into faucet_claims (user_id, address, amount, tx) values ($1,$2,$3,$4)', [user.id, to.toLowerCase(), amount, hash]);
    return { tx: hash, amount };
  }

  // ---------------- registration ----------------
  typedData(id: number, player: Address, userId: string, deadline: number) {
    return {
      domain: { name: 'KavrenTournaments', version: '1', chainId: this.chainId, verifyingContract: this.address },
      types: { Register: [{ name: 'tournamentId', type: 'uint256' }, { name: 'player', type: 'address' }, { name: 'kavrenId', type: 'bytes32' }, { name: 'deadline', type: 'uint256' }] },
      primaryType: 'Register' as const,
      message: { tournamentId: BigInt(id), player, kavrenId: keccak256(toBytes(userId)), deadline: BigInt(deadline) },
    };
  }

  async register(id: number, user: User, player: Address, deadline: number, signature: Hex) {
    const [t] = await this.db.query<any>('select * from tournaments where id = $1', [id]);
    if (!t || t.status !== 'open') throw new Error('Registration is not open.');
    const [dup] = await this.db.query('select 1 from registrations where tournament_id = $1 and (user_id = $2 or address = $3)', [id, user.id, player.toLowerCase()]);
    if (dup) throw new Error('Already registered (one wallet per player, one player per wallet).');
    const td = this.typedData(id, player, user.id, deadline);
    const ok = await verifyTypedData({ address: player, ...td, signature });
    if (!ok) throw new Error('The signature does not match that wallet.');
    const { v, r, s, yParity } = parseSignature(signature);
    const vv = v ?? BigInt(27 + (yParity ?? 0));
    const { hash } = await this.send('registerFor', [BigInt(id), player, td.message.kavrenId, BigInt(deadline), Number(vv), r, s]);
    await this.db.query('insert into registrations (tournament_id, user_id, address, tx) values ($1,$2,$3,$4)', [id, user.id, player.toLowerCase(), hash]);
    return { tx: hash };
  }

  // ---------------- matches ----------------
  private async users(id: number): Promise<Map<string, User>> {
    const rows = await this.db.query<any>(
      'select r.address, u.id, u.name, u.avatar from registrations r join users u on u.id = r.user_id where r.tournament_id = $1', [id]);
    return new Map(rows.map((r) => [r.address, { id: r.id, name: r.name, avatar: r.avatar }]));
  }

  /** Resolve byes, open rooms for every match whose two players are known. */
  async advance(id: number) {
    const [t] = await this.db.query<any>('select * from tournaments where id = $1', [id]);
    if (!t || t.status !== 'running') return;
    const rounds: BracketMatch[][] = t.bracket;
    const people = await this.users(id);
    // Settle byes, then carry every decided winner into its next-round slot (idempotent).
    for (const round of rounds)
      for (const m of round) {
        if (!m.winner && m.bye && m.a) {
          m.winner = m.a;
          m.reason = 'bye';
        }
        if (m.winner) this.propagate(rounds, m);
      }
    for (const round of rounds)
      for (const m of round) {
        if (m.winner || m.room || !m.a || !m.b) continue;
        const ua = people.get(m.a), ub = people.get(m.b);
        if (!ua || !ub) continue; // registered directly on chain without a Kavren account: handled by no-show
        const room = this.lobby.createReserved(t.game, [ua, ub], { tournamentId: id, round: m.round, index: m.index });
        m.room = room.code;
      }
    await this.db.query('update tournaments set bracket = $2 where id = $1', [id, JSON.stringify(rounds)]);
  }

  private propagate(rounds: BracketMatch[][], m: BracketMatch) {
    const next = rounds[m.round]?.[Math.floor(m.index / 2)];
    if (!next) return;
    // Byes exist only in round 1 (the bracket is sized to the next power of two, so every first-round
    // match has a player in slot a); every match therefore produces exactly one winner.
    if (m.index % 2 === 0) next.a = m.winner;
    else next.b = m.winner;
  }

  private async matchEnded(room: Room) {
    const { tournamentId: id, round, index } = room.meta!;
    const [t] = await this.db.query<any>('select * from tournaments where id = $1', [id]);
    if (!t || t.status !== 'running') return;
    const rounds: BracketMatch[][] = t.bracket;
    const m = rounds[round - 1][index];
    if (m.winner || m.room !== room.code) return;
    const winners = room.result!.winners;
    let winnerSeat: number | null = winners.length === 1 ? winners[0] : null;
    if (winnerSeat === null && room.result!.reason === 'nobody showed') winnerSeat = 0; // higher bracket slot advances
    if (winnerSeat === null) {
      // Draw (or no decision): play again.
      m.room = null;
      m.attempts += 1;
      await this.db.query('update tournaments set bracket = $2 where id = $1', [id, JSON.stringify(rounds)]);
      return this.advance(id);
    }
    const winner = winnerSeat === 0 ? m.a! : m.b!;
    const loser = winnerSeat === 0 ? m.b! : m.a!;
    const preimage = JSON.stringify({
      tournament: id, round, index, matchId: room.matchId, game: room.game,
      players: room.seats.map((s, seat) => ({ seat, userId: s!.user.id, address: seat === 0 ? m.a : m.b })),
      actions: room.actions, seed: room.seed, seedHash: room.seedHash, winners, reason: room.result!.reason,
    });
    const recordHash = keccak256(toBytes(preimage));
    await this.db.query('insert into tournament_records (tournament_id, round, idx, preimage) values ($1,$2,$3,$4) on conflict do nothing', [id, round, index, preimage]);
    const { hash, logs } = await this.send('recordMatch', [BigInt(id), round, index, winner, loser, recordHash]);
    Object.assign(m, { winner, matchId: room.matchId, reason: room.result!.reason, recordHash, tx: hash });
    const finished = parseEventLogs({ abi, logs, eventName: 'Finished' }).length > 0;
    await this.db.query('update tournaments set bracket = $2, status = $3 where id = $1', [id, JSON.stringify(rounds), finished ? 'finished' : 'running']);
    if (!finished) await this.advance(id);
  }

  // ---------------- views ----------------
  async list() {
    const rows = await this.db.query<any>(
      `select t.id, t.game, t.name, t.max_players, t.registration_ends, t.status, t.create_tx,
        (select count(*)::int from registrations r where r.tournament_id = t.id) as players
       from tournaments t order by t.id desc limit 50`);
    return rows;
  }

  async get(id: number) {
    const [t] = await this.db.query<any>('select * from tournaments where id = $1', [id]);
    if (!t) return null;
    const onchain = await this.read<any>('tournament', [BigInt(id)]);
    const regs = await this.db.query<any>(
      'select r.address, r.tx, u.id as user_id, u.name, u.avatar from registrations r join users u on u.id = r.user_id where r.tournament_id = $1 order by r.created_at', [id]);
    const { seed, ...pub } = t;
    return {
      ...pub,
      contract: this.address,
      chain: { status: STATUS[Number(onchain.status)], players: Number(onchain.players), champion: onchain.champion, bracketCommit: onchain.bracketCommit, bracketSeed: onchain.bracketSeed },
      seed: t.status === 'open' ? null : seed,
      players: regs,
    };
  }

  async record(id: number, round: number, index: number) {
    const [r] = await this.db.query<any>('select preimage from tournament_records where tournament_id = $1 and round = $2 and idx = $3', [id, round, index]);
    return r?.preimage ?? null;
  }
}

/** Deterministic Fisher-Yates over the roster from the revealed seed, then a single-elimination bracket. */
export function buildBracket(roster: string[], seed: Hex): BracketMatch[][] {
  const order = roster.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const h = BigInt(keccak256(toBytes(`${seed}:${i}`)));
    const j = Number(h % BigInt(i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let size = 2;
  while (size < order.length) size *= 2;
  const half = size / 2;
  const blank = (round: number, index: number): BracketMatch => ({ round, index, a: null, b: null, winner: null, bye: false, room: null, matchId: null, reason: null, recordHash: null, tx: null, attempts: 0 });
  const rounds: BracketMatch[][] = [];
  const first = Array.from({ length: half }, (_, k) => {
    const m = blank(1, k);
    m.a = order[k];
    m.b = order[half + k] ?? null;
    m.bye = m.b === null;
    return m;
  });
  rounds.push(first);
  for (let n = half / 2, r = 2; n >= 1; n /= 2, r++) rounds.push(Array.from({ length: n }, (_, k) => blank(r, k)));
  return rounds;
}

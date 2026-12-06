// Numbers about circuits and the platform. Everything is counted from stored rows or read from X Layer;
// nothing is estimated. `plays` are finished browser games reported by the game client (the server does not
// referee those), so they are counted separately from league games, which the server plays itself.

import { PUBLISHED_CIRCUITS, KAVREN_PROCESSOR, circuitsAbi } from '@kavren/circuits';
import type { createPublicClient } from 'viem';
import type { Db } from './db.ts';

const SCHEMA = `create table if not exists circuit_plays (
  circuit integer not null, result text not null, created_at timestamptz not null default now())`;

export interface CircuitStat {
  id: number; name: string; game: string; house: boolean; author: string | null; owner: string | null; tx: string | null;
  plays: number; league: { played: number; wins: number; draws: number; losses: number; titles: number };
}

export class CircuitStats {
  db: Db;
  pc: ReturnType<typeof createPublicClient>;
  private owners = new Map<number, { at: number; owner: string }>();
  private hits = new Map<string, { at: number; n: number }>();
  constructor(db: Db, pc: ReturnType<typeof createPublicClient>) {
    this.db = db;
    this.pc = pc;
  }
  async init() {
    await this.db.query(SCHEMA);
  }

  /** Current owner of the circuit NFT, read from the processor (cached ten minutes). Null if X Layer does not answer. */
  private async loadOwners(ids: number[]) {
    const stale = ids.filter((i) => Date.now() - (this.owners.get(i)?.at ?? 0) > 600_000);
    if (!stale.length) return;
    try {
      const r = await this.pc.multicall({
        contracts: stale.map((i) => ({ address: KAVREN_PROCESSOR.circuits, abi: circuitsAbi, functionName: 'ownerOf', args: [BigInt(i)] })) as any,
        multicallAddress: '0xcA11bde05977b3631167028862bE2a173976CA11',
      });
      r.forEach((x: any, k: number) => { if (x.status === 'success') this.owners.set(stale[k], { at: Date.now(), owner: String(x.result) }); });
    } catch { /* keep whatever is cached */ }
  }

  async all(): Promise<CircuitStat[]> {
    const community = await this.db.query<any>(
      'select c.id, c.name, c.game, c.tx, c.author_address, u.name as author from community_circuits c left join users u on u.id = c.author_user');
    const plays = new Map((await this.db.query<any>('select circuit, count(*)::int as n from circuit_plays group by circuit')).map((r) => [r.circuit, r.n]));
    const games = await this.db.query<any>("select circuits, winners from league_matches where status = 'done'");
    const titles = new Map((await this.db.query<any>("select champion, count(*)::int as n from leagues where status = 'finished' group by champion")).map((r) => [r.champion, r.n]));
    const base = [
      ...PUBLISHED_CIRCUITS.map((c) => ({ id: Number(c.id), name: c.name, game: c.game as string, house: true, author: 'Kavren', tx: c.tx as string | null, fallback: null as string | null })),
      ...community.map((c) => ({ id: c.id, name: c.name, game: c.game, house: false, author: c.author, tx: c.tx, fallback: c.author_address as string | null })),
    ];
    await this.loadOwners(base.map((b) => b.id));
    return base.map(({ fallback, ...b }) => {
      const league = { played: 0, wins: 0, draws: 0, losses: 0, titles: titles.get(b.id) ?? 0 };
      for (const g of games) {
        const seat = g.circuits.indexOf(b.id);
        if (seat < 0) continue;
        league.played++;
        if (!g.winners.length) league.draws++;
        else if (g.winners.includes(seat)) league.wins++;
        else league.losses++;
      }
      return { ...b, owner: this.owners.get(b.id)?.owner ?? fallback, plays: plays.get(b.id) ?? 0, league };
    });
  }

  /** One circuit: totals, its league games, and the latest decisions it made in them. */
  async history(id: number) {
    const stat = (await this.all()).find((c) => c.id === id);
    if (!stat) return null;
    const rows = await this.db.query<any>(
      `select m.id, m.league_id, m.circuits, m.winners, m.reason, m.decisions, m.played_at, l.season, l.record_tx, l.status as league_status
       from league_matches m join leagues l on l.id = m.league_id
       where m.status = 'done' and m.circuits @> $1::jsonb order by m.played_at desc limit 20`, [JSON.stringify([id])]);
    const names = new Map((await this.all()).map((c) => [c.id, c.name]));
    const decisions = rows.slice(0, 4).flatMap((m) =>
      m.decisions.filter((d: any) => d.circuit === id && d.options > 1).slice(-6).reverse().map((d: any) => ({ ...d, match: m.id }))).slice(0, 12);
    const entries = await this.db.query<any>('select e.league_id, e.tx, l.season, l.status, l.champion from league_entries e join leagues l on l.id = e.league_id where e.circuit = $1 order by e.league_id desc', [id]);
    return {
      ...stat,
      matches: rows.map((m) => {
        const seat = m.circuits.indexOf(id);
        const other = m.circuits[1 - seat];
        return {
          id: m.id, league: m.league_id, season: m.season, opponent: other, opponent_name: names.get(other) ?? `#${other}`,
          result: !m.winners.length ? 'draw' : m.winners.includes(seat) ? 'win' : 'loss', reason: m.reason, played_at: m.played_at, record_tx: m.record_tx,
        };
      }),
      decisions,
      entries,
    };
  }

  /** A finished browser game against a circuit. `who` is the client address, used only to limit the rate. */
  async played(id: number, result: string, who: string) {
    if (!['win', 'loss', 'draw'].includes(result)) throw new Error('bad result');
    const h = this.hits.get(who);
    if (h && Date.now() - h.at < 3_600_000) {
      if (++h.n > 40) throw new Error('too many games reported');
    } else {
      if (this.hits.size > 5000) this.hits.clear();
      this.hits.set(who, { at: Date.now(), n: 1 });
    }
    const known = PUBLISHED_CIRCUITS.some((c) => Number(c.id) === id) || (await this.db.query('select 1 from community_circuits where id = $1', [id])).length > 0;
    if (!known) throw new Error('no such circuit');
    await this.db.query('insert into circuit_plays (circuit, result) values ($1, $2)', [id, result]);
    return { ok: true };
  }

  /** Platform totals for the website. `txs` counts distinct transaction hashes Kavren has on record. */
  async totals() {
    const one = async (sql: string) => Number((await this.db.query<any>(sql))[0]?.n ?? 0);
    // GO87_kNDyVtn is a scripted deployment check by the team, not a game between players.
    const online = await one("select count(*) as n from matches where id <> 'GO87_kNDyVtn'");
    const league = await one("select count(*) as n from league_matches where status = 'done'");
    const versus = await one('select count(*) as n from circuit_plays');
    const hashes = new Set<string>([KAVREN_PROCESSOR.createTx, ...PUBLISHED_CIRCUITS.map((c) => c.tx)]);
    const collect = async (sql: string) => {
      for (const r of await this.db.query<any>(sql).catch(() => [])) for (const v of Object.values(r)) if (typeof v === 'string' && /^0x[0-9a-f]{64}$/i.test(v)) hashes.add(v);
    };
    await collect('select create_tx, start_tx, record_tx, finish_tx from leagues');
    await collect('select tx from league_entries');
    await collect('select create_tx, start_tx from tournaments');
    await collect('select tx from registrations');
    await collect('select tx from community_circuits');
    await collect('select tx from faucet_claims');
    return { matches: online + league + versus, online, league, versus, circuits: PUBLISHED_CIRCUITS.length + (await one('select count(*) as n from community_circuits')), txs: hashes.size };
  }
}

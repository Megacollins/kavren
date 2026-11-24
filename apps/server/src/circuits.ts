// Community circuits: opponents players design in Circuit Studio and tape out themselves.
// The server lists a circuit only after checking the chain: it must exist on the Kavren processor,
// its netlist must be exactly what the Studio compiler produces from the submitted weights (so the
// listed weights are the truth), and its author is whoever owns the circuit NFT.

import { createPublicClient, http, verifyMessage, type Address, type Hex } from 'viem';
import { compileScorer, bytesToHex, circuitsAbi, KAVREN_PROCESSOR, PUBLISHED_CIRCUITS, LAYOUT } from '@kavren/circuits';
import type { Db } from './db.ts';
import type { User } from './store.ts';
import type { GameId } from '@kavren/engine';

const SCHEMA = `create table if not exists community_circuits (
  id integer primary key, game text not null, name text not null, weights jsonb not null,
  gates integer not null, author_user text references users(id), author_address text not null,
  tx text, created_at timestamptz not null default now())`;

const GAMES = ['chess', 'checkers', 'ludo', 'pool'];
const OFFICIAL = new Set(PUBLISHED_CIRCUITS.map((c) => Number(c.id)));

export class CommunityCircuits {
  db: Db;
  pc: ReturnType<typeof createPublicClient>;
  constructor(db: Db, rpc = process.env.CHAIN_RPC ?? 'https://rpc.xlayer.tech') {
    this.db = db;
    const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [rpc] } } } as const;
    this.pc = createPublicClient({ chain, transport: http(rpc, { timeout: 20_000 }) });
  }

  async init() {
    await this.db.query(SCHEMA);
  }

  /** The exact message the circuit's owner signs to list it (binds id, game, name and weights). */
  static listingMessage(id: number, game: string, name: string, weights: number[]) {
    return `Kavren: list circuit #${id} as "${name}" for ${game}, weights ${weights.join(',')}`;
  }

  async register(user: User, b: { id: unknown; game: unknown; name: unknown; weights: unknown; tx?: unknown; signature?: unknown }) {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id < 1) throw new Error('bad circuit id');
    if (OFFICIAL.has(id)) throw new Error('that is one of the official opponents');
    if (typeof b.game !== 'string' || !GAMES.includes(b.game)) throw new Error('unknown game');
    const name = typeof b.name === 'string' ? b.name.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
    if (!/^[\p{L}\p{N} _.'-]{2,24}$/u.test(name)) throw new Error('Name must be 2-24 letters, numbers or spaces.');
    const weights = b.weights;
    if (!Array.isArray(weights) || weights.length !== 8 || weights.some((w) => !Number.isInteger(w) || Math.abs(w) > 15)) throw new Error('weights must be 8 integers between -15 and 15');
    const compiled = compileScorer({ features: LAYOUT[b.game as GameId], weights: weights as number[] });
    const C = KAVREN_PROCESSOR.circuits;
    let netlist: string, owner: Address, info: readonly [number, number, number, number];
    try {
      [netlist, owner, info] = await Promise.all([
        this.pc.readContract({ address: C, abi: circuitsAbi, functionName: 'netlist', args: [BigInt(id)] }) as Promise<string>,
        this.pc.readContract({ address: C, abi: circuitsAbi, functionName: 'ownerOf', args: [BigInt(id)] }) as Promise<Address>,
        this.pc.readContract({ address: C, abi: circuitsAbi, functionName: 'circuitInfo', args: [BigInt(id)] }) as Promise<readonly [number, number, number, number]>,
      ]);
    } catch {
      throw new Error(`Circuit #${id} is not on the Kavren processor (yet). Wait for the tapeout to confirm.`);
    }
    if (netlist.toLowerCase() !== bytesToHex(compiled.netlist)) throw new Error('That circuit was not built from these weights.');
    if (info[0] !== compiled.nIn || info[1] !== compiled.nOut || info[2] !== 0) throw new Error('circuit shape does not match');
    // Only the circuit's owner may list it: they sign the listing with the wallet that holds the NFT.
    const sig = typeof b.signature === 'string' && /^0x[0-9a-fA-F]{130}$/.test(b.signature) ? (b.signature as Hex) : null;
    if (!sig) throw new Error('Listing needs a signature from the wallet that owns the circuit.');
    const ok = await verifyMessage({ address: owner, message: CommunityCircuits.listingMessage(id, b.game, name, weights as number[]), signature: sig }).catch(() => false);
    if (!ok) throw new Error('That signature is not from the circuit’s owner.');
    const [existing] = await this.db.query('select 1 from community_circuits where id = $1', [id]);
    if (existing) throw new Error(`Circuit #${id} is already listed.`);
    const tx = typeof b.tx === 'string' && /^0x[0-9a-fA-F]{64}$/.test(b.tx) ? b.tx : null;
    await this.db.query(
      `insert into community_circuits (id, game, name, weights, gates, author_user, author_address, tx)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, b.game, name, JSON.stringify(weights), compiled.gates, user.id, owner.toLowerCase(), tx],
    );
    return { id, game: b.game, name, gates: compiled.gates, author: owner };
  }

  async list(game?: string) {
    const rows = await this.db.query<any>(
      `select c.id, c.game, c.name, c.weights, c.gates, c.author_address, c.tx, c.created_at, u.name as author_name
       from community_circuits c left join users u on u.id = c.author_user
       ${game && GAMES.includes(game) ? 'where c.game = $1' : ''} order by c.created_at desc limit 200`,
      game && GAMES.includes(game) ? [game] : [],
    );
    return rows;
  }
}

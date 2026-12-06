// End to end on a local chain: the real KavrenLeague bytecode, house entries, a community circuit entered by
// its owner's signature, the revealed seed, every game stored and replayable, results and champion on chain.
// The processor is a mock (ownerOf only) placed at the real address, so games here are chosen locally by the same
// netlists; playLeagueGame itself is tested against a chain that does not answer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createPublicClient, createTestClient, createWalletClient, http, keccak256, toBytes, type Hex } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { checkers } from '@kavren/engine';
import { KAVREN_PROCESSOR, PERSONALITIES, checkersCandidates, decide, playLeagueGame, type LeagueGame } from '@kavren/circuits';

const PORT = 8573;
const RPC = `http://127.0.0.1:${PORT}`;
const ORG_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'; // anvil dev key #1 (local chain only)
const chain = { id: 196, name: 'local', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const art = (n: string, f = n) => JSON.parse(readFileSync(new URL(`../../../contracts/out/${f}/${n}.json`, import.meta.url), 'utf8'));
const L = art('KavrenLeague', 'KavrenLeague.sol');
const P = art('MockProcessor', 'KavrenLeague.t.sol');

let anvil: ChildProcess;
let db: any;
let league: any;
let mod: any;
const pc = createPublicClient({ chain, transport: http(RPC), pollingInterval: 100 });
const org = privateKeyToAccount(ORG_KEY);
const author = privateKeyToAccount(generatePrivateKey());

/** A complete checkers game chosen by the same circuits, evaluated locally. */
async function localPlay(game: any, seats: any, seed: string): Promise<LeagueGame> {
  const circuits = seats.map((p: any) => Number(p.onchain.id)) as [number, number];
  const actions: string[] = [];
  const decisions: any[] = [];
  let s = checkers.init({}, seed);
  for (let ply = 0; ply < 300 && checkers.toAct(s) !== null; ply++) {
    const c = checkersCandidates(s);
    const d = await decide(seats[checkers.toAct(s)!], c, seed, ply);
    decisions.push({ ply, seat: checkers.toAct(s), circuit: circuits[checkers.toAct(s)!], options: c.length, top: [], chosen: d.label, ms: 0 });
    actions.push(d.action);
    s = checkers.apply(s, checkers.decode(d.action));
  }
  const o = checkers.outcome(s);
  return { game, seed, circuits, actions, decisions, winners: o.winners, reason: o.reason ?? 'move limit reached: draw' };
}

before(async () => {
  anvil = spawn('anvil', ['--port', String(PORT), '--chain-id', '196', '--silent'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await pc.getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  const wc = createWalletClient({ account: org, chain, transport: http(RPC) });
  const tc = createTestClient({ chain, mode: 'anvil', transport: http(RPC) });
  await tc.setCode({ address: KAVREN_PROCESSOR.circuits, bytecode: P.deployedBytecode.object });
  const set = async (id: bigint, owner: string) => pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: KAVREN_PROCESSOR.circuits, abi: P.abi, functionName: 'set', args: [id, owner] }) });
  for (const id of [3n, 4n, 5n]) await set(id, org.address); // house circuits: owned by the admin
  await set(12n, author.address);
  const hash = await wc.deployContract({ abi: L.abi, bytecode: L.bytecode.object, args: [KAVREN_PROCESSOR.circuits, org.address, org.address] });
  const address = (await pc.waitForTransactionReceipt({ hash })).contractAddress!;

  process.env.DATA_DIR = 'memory';
  const { openDb } = await import('../src/db.ts');
  const { Tournaments } = await import('../src/tournaments.ts');
  const { CommunityCircuits } = await import('../src/circuits.ts');
  mod = await import('../src/league.ts');
  db = await openDb();
  await new CommunityCircuits(db, RPC).init();
  await mod.League.schema(db);
  await db.query("insert into community_circuits (id, game, name, weights, gates, author_address) values (12, 'checkers', 'Test circuit', $1, 100, $2)", [JSON.stringify([9, 1, 2, -8, 0, 0, 3, 1]), author.address.toLowerCase()]);
  const t = new Tournaments(db, {} as any, '0x0000000000000000000000000000000000000001', ORG_KEY, RPC);
  league = new mod.League(db, t, address, { play: localPlay });
});

after(async () => {
  await db?.close();
  anvil?.kill();
});

test('standings use points, then wins, then the games between the tied circuits, then entry order', () => {
  const e = [0, 1, 2].map((idx) => ({ idx, circuit: idx + 1 }));
  const s = mod.standings(e, [{ a: 0, b: 1, outcome: 2 }, { a: 0, b: 2, outcome: 1 }, { a: 1, b: 2, outcome: 0 }]);
  assert.deepEqual(s.map((x: any) => [x.circuit, x.points]), [[2, 4], [1, 3], [3, 1]]);
  const tied = mod.standings(e, [{ a: 0, b: 1, outcome: 2 }, { a: 0, b: 2, outcome: 1 }, { a: 1, b: 2, outcome: 2 }, { a: 0, b: 2, outcome: 0 }, { a: 1, b: 2, outcome: 0 }]);
  assert.deepEqual(tied.map((x: any) => [x.circuit, x.points, x.wins]), [[3, 5, 1], [2, 4, 1], [1, 4, 1]]); // 2 beat 1
  assert.deepEqual(mod.standings(e, []).map((x: any) => x.circuit), [1, 2, 3]);
});

test('a league game is never produced without X Layer', async () => {
  const dead = { multicall: async () => { throw new Error('down'); }, readContract: async () => { throw new Error('down'); }, call: async () => { throw new Error('down'); } } as any;
  const seats = [3, 4].map((id) => PERSONALITIES.find((p) => Number(p.onchain?.id) === id)!) as any;
  await assert.rejects(playLeagueGame('checkers', seats, 'x', dead, { retries: 0 }), /no answer from X Layer.*\(down\)/);
});

test('the runner scores through a client that can batch eval() calls', () => {
  const runner = new mod.League(db, league.t, league.address);
  assert.ok(runner.evalClient.chain.contracts.multicall3.address);
});

test('a season runs from creation to champion with every result on chain', async () => {
  const { id } = await league.create('checkers', new Date(Date.now() + 6000));
  let l = await league.get(id);
  assert.deepEqual(l.entries.map((e: any) => [e.circuit, e.house]), [[3, true], [4, true], [5, true]]);
  assert.equal(l.seed, null); // secret until the league starts
  await assert.rejects(league.create('checkers', new Date(Date.now() + 6000)), /already exists/);

  const deadline = Math.floor(Date.now() / 1000) + 600;
  const td = league.typedData(id, 12, deadline);
  await assert.rejects(league.enter(id, 12, deadline, await privateKeyToAccount(generatePrivateKey()).signTypedData(td)), /Only the wallet/);
  await league.enter(id, 12, deadline, await author.signTypedData(td));
  await assert.rejects(league.enter(id, 12, deadline, await author.signTypedData(td)), /already entered/);

  await new Promise((r) => setTimeout(r, 6500));
  for (let i = 0; i < 20 && (await league.get(id)).status !== 'finished'; i++) await league.tick();
  l = await league.get(id);
  assert.equal(l.status, 'finished');
  assert.equal(l.matches.length, 12); // four circuits, double round robin
  assert.equal(keccak256(l.seed), l.seed_commit);

  const read = (functionName: string) => pc.readContract({ address: league.address, abi: L.abi, functionName, args: [BigInt(id)] }) as Promise<any>;
  const on = await read('league');
  assert.equal(Number(on.champion), l.champion);
  assert.equal(on.seed, l.seed);
  const pts = await read('points');
  for (const s of l.standings) assert.equal(Number(pts[s.idx]), s.points); // the contract's own tally

  const logs = await pc.getContractEvents({ address: league.address, abi: L.abi, eventName: 'MatchRecorded', fromBlock: 0n }) as any[];
  assert.equal(logs.length, 12);
  for (const m of l.matches) {
    const full = await mod.leagueMatch(db, m.id);
    assert.equal(keccak256(toBytes(full.record)), m.replay_hash);
    assert.equal(full.seed, mod.gameSeed(l.seed as Hex, m.a, m.b, m.leg));
    assert.ok(logs.some((e) => e.args.replayHash === m.replay_hash && e.args.outcome === m.outcome && e.args.leg === m.leg));
    let s = checkers.init({}, full.seed);
    for (const a of full.actions) s = checkers.apply(s, checkers.decode(a));
    assert.deepEqual(checkers.outcome(s).winners, m.winners);
  }

  const { CircuitStats } = await import('../src/circuit-stats.ts');
  const stats = new CircuitStats(db, pc as any);
  await stats.init();
  const h: any = await stats.history(12);
  assert.equal(h.league.played, 6);
  assert.equal(h.matches.length, 6);
  assert.equal(h.league.wins + h.league.draws + h.league.losses, 6);
  await stats.played(12, 'win', 'ip');
  assert.equal((await stats.history(12))!.plays, 1);
  await assert.rejects(stats.played(999, 'win', 'ip'), /no such circuit/);
  assert.equal((await stats.totals()).league, 12);
});

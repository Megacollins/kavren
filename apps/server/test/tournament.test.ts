// End to end: a local chain (anvil, chain id 196), the real KavrenTournaments bytecode, the game server,
// three guests with their own wallets. Gasless registration, bracket from the revealed seed, matches
// played over sockets, every result on chain with a record hash that matches the served preimage.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, keccak256, toBytes, type Hex } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { io as connect, type Socket } from 'socket.io-client';

const PORT = 8571;
const RPC = `http://127.0.0.1:${PORT}`;
const ORG_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'; // anvil dev key #1 (local chain only)
const ADMIN = 'test-admin-token-0123456789abcdef';
const chain = { id: 196, name: 'local', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const artifact = JSON.parse(readFileSync(new URL('../../../contracts/out/KavrenTournaments.sol/KavrenTournaments.json', import.meta.url), 'utf8'));

let anvil: ChildProcess;
let srv: any;
let base = '';
const sockets: Socket[] = [];

before(async () => {
  anvil = spawn('anvil', ['--port', String(PORT), '--chain-id', '196', '--silent'], { stdio: 'ignore' });
  const pc = createPublicClient({ chain, transport: http(RPC) });
  for (let i = 0; i < 50; i++) {
    try { await pc.getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  const org = privateKeyToAccount(ORG_KEY);
  const wc = createWalletClient({ account: org, chain, transport: http(RPC) });
  const hash = await wc.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [org.address, org.address] });
  const address = (await pc.waitForTransactionReceipt({ hash })).contractAddress!;
  Object.assign(process.env, { DATA_DIR: 'memory', TOURNAMENTS_ADDRESS: address, ORGANIZER_KEY: ORG_KEY, CHAIN_RPC: RPC, ADMIN_TOKEN: ADMIN, NO_SHOW_MS: '60000' });
  const { startServer } = await import('../src/app.ts');
  srv = await startServer(0);
  base = `http://localhost:${srv.port}`;
});

after(async () => {
  for (const s of sockets) s.disconnect();
  await srv?.close();
  anvil?.kill();
});

const j = async (path: string, init: RequestInit = {}) => {
  const r = await fetch(base + path, init);
  const b = await r.json();
  if (!r.ok) throw new Error(`${path}: ${b.error}`);
  return b;
};

function client(token: string): Promise<Socket & { next: (pred: (s: any) => boolean) => Promise<any> }> {
  return new Promise((resolve) => {
    const s = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true }) as any;
    sockets.push(s);
    const seen = new Map<string, any>();
    const waiters: [(x: any) => boolean, (x: any) => void][] = [];
    s.on('room:update', (snap: any) => {
      seen.set(snap.code, snap);
      for (const w of [...waiters]) if (w[0](snap)) { waiters.splice(waiters.indexOf(w), 1); w[1](snap); }
    });
    s.next = (pred: (x: any) => boolean) => new Promise((res) => {
      const hit = [...seen.values()].find(pred);
      return hit ? res(hit) : waiters.push([pred, res]);
    });
    s.on('connect', () => resolve(s));
  });
}

test('a three-player tournament runs end to end with every result on chain', async () => {
  const cfg = await j('/api/tournaments/config');
  assert.equal(cfg.enabled, true);

  await assert.rejects(() => j('/api/admin/tournaments', { method: 'POST', body: '{}', headers: { authorization: 'Bearer wrong' } }), /admin only/);
  const created = await j('/api/admin/tournaments', {
    method: 'POST', headers: { authorization: `Bearer ${ADMIN}` },
    body: JSON.stringify({ game: 'chess', name: 'Test Cup', maxPlayers: 8, hours: 1 }),
  });
  const id = created.id;

  const people = [];
  for (const name of ['Kim', 'Lee', 'Max']) {
    const g = await j('/api/guest', { method: 'POST', body: JSON.stringify({ name }) });
    const wallet = privateKeyToAccount(generatePrivateKey());
    people.push({ ...g, wallet });
  }
  for (const p of people) {
    const auth = { authorization: `Bearer ${p.token}` };
    const { deadline, typedData } = await j(`/api/tournaments/${id}/typed-data?address=${p.wallet.address}`, { headers: auth });
    const td = { ...typedData, message: { ...typedData.message, tournamentId: BigInt(typedData.message.tournamentId), deadline: BigInt(typedData.message.deadline) } };
    const signature = await p.wallet.signTypedData(td);
    const r = await j(`/api/tournaments/${id}/register`, { method: 'POST', headers: auth, body: JSON.stringify({ address: p.wallet.address, deadline, signature }) });
    assert.match(r.tx, /^0x[0-9a-f]{64}$/);
  }
  // A second registration for the same user is refused.
  const again = await fetch(`${base}/api/tournaments/${id}/register`, {
    method: 'POST', headers: { authorization: `Bearer ${people[0].token}` },
    body: JSON.stringify({ address: people[0].wallet.address, deadline: 1, signature: '0x' + '1'.repeat(130) }),
  });
  assert.equal(again.status, 400);

  const before = await j(`/api/tournaments/${id}`);
  assert.equal(before.chain.players, 3);
  assert.equal(before.seed, null, 'seed hidden before start');

  const clients = await Promise.all(people.map((p) => client(p.token)));
  const started = await j(`/api/admin/tournaments/${id}/start`, { method: 'POST', headers: { authorization: `Bearer ${ADMIN}` } });
  assert.equal(started.bracket.length, 2, 'semi-final + final for 3 players (one bye)');

  const after1 = await j(`/api/tournaments/${id}`);
  assert.equal(after1.chain.bracketSeed, after1.seed);
  assert.equal(keccak256(after1.seed as Hex), after1.chain.bracketCommit, 'revealed seed matches the commitment');

  // Play every live match: White resigns immediately, so Black (seat 1) wins.
  const byAddr = new Map(people.map((p, i) => [p.wallet.address.toLowerCase(), i]));
  for (let round = 0; round < 3; round++) {
    const t = await j(`/api/tournaments/${id}`);
    if (t.status === 'finished') break;
    const live = t.bracket.flat().filter((m: any) => m.room && !m.winner);
    assert.ok(live.length > 0, 'a match is open');
    for (const m of live) {
      const white = clients[byAddr.get(m.a)!];
      await white.next((s) => s.code === m.room && s.status === 'playing');
      white.emit('game:resign', { code: m.room });
    }
    for (let k = 0; k < 50; k++) {
      const t2 = await j(`/api/tournaments/${id}`);
      if (t2.bracket.flat().filter((m: any) => live.some((l: any) => l.room === m.room)).every((m: any) => m.tx)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  const done = await j(`/api/tournaments/${id}`);
  assert.equal(done.status, 'finished');
  assert.equal(done.chain.status, 'finished');
  const final = done.bracket[1][0];
  assert.equal(done.chain.champion.toLowerCase(), final.winner);
  for (const m of done.bracket.flat().filter((x: any) => !x.bye)) {
    const pre = await (await fetch(`${base}/api/tournaments/${id}/records/${m.round}/${m.index}`)).text();
    assert.equal(keccak256(toBytes(pre)), m.recordHash, 'served preimage hashes to the on-chain record hash');
    assert.equal(JSON.parse(pre).reason, 'resignation');
  }
});

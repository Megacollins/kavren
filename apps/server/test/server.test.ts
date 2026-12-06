import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { io as connect, type Socket } from 'socket.io-client';

process.env.DATA_DIR = 'memory';
process.env.ABANDON_MS = '1500';
process.env.GUEST_AWAY_MS = '1000';
const { startServer } = await import('../src/app.ts');

let srv: Awaited<ReturnType<typeof startServer>>;
let base = '';
const sockets: Socket[] = [];

before(async () => {
  srv = await startServer(0);
  base = `http://localhost:${srv.port}`;
});
after(async () => {
  for (const s of sockets) s.disconnect();
  await srv.close();
});

async function guest(name: string) {
  const r = await fetch(`${base}/api/guest`, { method: 'POST', body: JSON.stringify({ name }) });
  assert.equal(r.status, 200);
  return (await r.json()) as { token: string; user: { id: string; name: string } };
}

function client(token: string): Promise<Socket & { last: () => any; next: (pred?: (s: any) => boolean) => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const s = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true }) as any;
    sockets.push(s);
    let last: any = null;
    const waiters: [(x: any) => boolean, (x: any) => void][] = [];
    s.on('room:update', (snap: any) => {
      last = snap;
      for (const w of [...waiters]) if (w[0](snap)) { waiters.splice(waiters.indexOf(w), 1); w[1](snap); }
    });
    s.last = () => last;
    s.next = (pred = () => true) => new Promise((res) => (last && pred(last) ? res(last) : waiters.push([pred, res])));
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

const emit = (s: Socket, ev: string, p: unknown): Promise<any> => new Promise((r) => s.emit(ev, p, r));

test('guest names are validated', async () => {
  const bad = await fetch(`${base}/api/guest`, { method: 'POST', body: JSON.stringify({ name: '<script>' }) });
  assert.equal(bad.status, 400);
  const me = await fetch(`${base}/api/me`, { headers: { authorization: 'Bearer ' + 'f'.repeat(64) } });
  assert.equal(me.status, 401);
});

test('private chess room: join by code, illegal moves refused, checkmate recorded with seed reveal', async () => {
  const a = await guest('Ada');
  const b = await guest('Bo');
  const ca = await client(a.token);
  const cb = await client(b.token);
  const { code } = await emit(ca, 'room:create', { game: 'chess' });
  assert.match(code, /^[A-Z2-9]{6}$/);
  const j = await emit(cb, 'room:join', { code });
  assert.equal(j.seat, 1);
  const snap = await ca.next((s) => s.status === 'playing');
  assert.equal(snap.seats[0].name, 'Ada');

  // Black cannot move first; wrong sequence numbers are refused.
  assert.match((await emit(cb, 'game:action', { code, action: 'e7e5', seq: 0 })).error, /not your turn/);
  assert.match((await emit(ca, 'game:action', { code, action: 'e2e5', seq: 0 })).error, /not a legal move/);
  assert.match((await emit(ca, 'game:action', { code, action: 'f2f3', seq: 3 })).error, /out of date/);

  const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  for (const [i, mv] of moves.entries()) assert.deepEqual(await emit(i % 2 ? cb : ca, 'game:action', { code, action: mv, seq: i }), { ok: true });
  const end = await ca.next((s) => s.status === 'over' && s.seed);
  assert.deepEqual(end.result.winners, [1]);
  assert.equal(end.result.reason, 'checkmate');
  assert.equal(createHash('sha256').update(end.seed).digest('hex'), end.seedHash, 'revealed seed matches the commitment');

  await new Promise((r) => setTimeout(r, 200));
  const rec = await (await fetch(`${base}/api/matches/${end.matchId}`)).json();
  assert.deepEqual(rec.actions, moves);
  const prof = await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${b.token}` } })).json();
  assert.equal(prof.matches[0].id, end.matchId);
});

test('quick match is rated and moves Elo', async () => {
  const a = await guest('Cy');
  const b = await guest('Di');
  const ca = await client(a.token);
  const cb = await client(b.token);
  assert.equal((await emit(ca, 'queue:join', { game: 'checkers' })).matched, false);
  const found = new Promise<any>((r) => ca.once('match:found', r));
  const m = await emit(cb, 'queue:join', { game: 'checkers' });
  assert.equal(m.matched, true);
  const { code } = await found;
  await ca.next((s) => s.code === code && s.status === 'playing');
  ca.emit('game:resign', { code });
  const end = await cb.next((s) => s.code === code && s.result?.ratingDelta);
  assert.deepEqual(end.result.winners, [1]);
  const board = await (await fetch(`${base}/api/leaderboard/checkers`)).json();
  const di = board.find((r: any) => r.name === 'Di');
  const cy = board.find((r: any) => r.name === 'Cy');
  assert.equal(di.rating, 1216);
  assert.equal(cy.rating, 1184);
});

test('ludo: the seed stays hidden during play and dice come from the server', async () => {
  const a = await guest('Eve');
  const b = await guest('Fin');
  const ca = await client(a.token);
  const cb = await client(b.token);
  const { code } = await emit(ca, 'room:create', { game: 'ludo', config: { players: 2 } });
  await emit(cb, 'room:join', { code });
  const s0 = await ca.next((s) => s.status === 'playing');
  assert.equal(s0.state.seed, '', 'seed redacted');
  assert.equal(s0.seed, null);
  assert.deepEqual(await emit(ca, 'game:action', { code, action: 'r', seq: 0 }), { ok: true });
  const s1 = await ca.next((s) => s.seq === 1);
  assert.ok(s1.state.roll >= 1 && s1.state.roll <= 6);
  assert.equal(s1.state.seed, '');
});

test('reconnect returns the player to their seat; abandoning loses', async () => {
  const a = await guest('Gil');
  const b = await guest('Hal');
  const ca = await client(a.token);
  let cb = await client(b.token);
  const { code } = await emit(ca, 'room:create', { game: 'chess' });
  await emit(cb, 'room:join', { code });
  await ca.next((s) => s.status === 'playing');
  cb.disconnect();
  const gone = await ca.next((s) => s.seats[1] && !s.seats[1].connected);
  assert.equal(gone.status, 'playing');
  cb = await client(b.token);
  const back = await cb.next((s) => s.code === code);
  assert.equal(back.seats[1].connected, true);
  assert.equal(back.seats[1].name, 'Hal');
  cb.disconnect();
  const end = await ca.next((s) => s.status === 'over');
  assert.equal(end.result.reason, 'abandoned');
  assert.deepEqual(end.result.winners, [0]);
});

test('a room survives its host leaving to send the invite, and starts when everyone is there', async () => {
  const a = await guest('Host');
  const b = await guest('Friend');
  const ca = await client(a.token);
  const { code } = await emit(ca, 'room:create', { game: 'checkers' });
  ca.disconnect(); // the phone switched to another app
  await new Promise((r) => setTimeout(r, 200));
  const cb = await client(b.token);
  const joined = await emit(cb, 'room:join', { code });
  assert.equal(joined.seat, 1);
  assert.equal(joined.snapshot.status, 'lobby'); // no clock runs against an absent host
  assert.equal(joined.snapshot.seats[0].connected, false);
  const back = await client(a.token);
  const r = await emit(back, 'room:join', { code });
  assert.equal(r.seat, 0);
  assert.equal(r.snapshot.status, 'playing');
});

test('a guest who leaves before the start frees the seat', async () => {
  const a = await guest('Host two');
  const b = await guest('Leaver');
  const ca = await client(a.token);
  const { code } = await emit(ca, 'room:create', { game: 'ludo', config: { players: 3 } });
  const cb = await client(b.token);
  await emit(cb, 'room:join', { code });
  cb.disconnect();
  await ca.next((s) => s.code === code && s.seats[1] && !s.seats[1].connected);
  await ca.next((s) => s.code === code && s.seats[1] === null); // cleared by the next sweep
});

test('pool shots are simulated by the server', async () => {
  const a = await guest('Ivy');
  const b = await guest('Jo');
  const ca = await client(a.token);
  const cb = await client(b.token);
  const { code } = await emit(ca, 'room:create', { game: 'pool' });
  await emit(cb, 'room:join', { code });
  await ca.next((s) => s.status === 'playing');
  assert.match((await emit(ca, 'game:action', { code, action: 's:-;1,0;500;0,0', seq: 0 })).error, /place the cue ball/);
  const brk = 's:5350,6350;1000000,10000;1000;0,100';
  assert.deepEqual(await emit(ca, 'game:action', { code, action: brk, seq: 0 }), { ok: true });
  const s1 = await cb.next((s) => s.seq === 1);
  assert.equal(s1.state.broken, true);
  assert.equal(s1.lastAction, brk);
});

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { io as connect, type Socket } from 'socket.io-client';

process.env.DATA_DIR = 'memory';
process.env.ABANDON_MS = '1500';
process.env.RULESETS_ALL = '1';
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

const RATED_NAIJA = { dice: 2, blockades: false, killToGoHome: false, threeSixes: true, mustCapture: false };

test('rulesets: separate queues, ratings and leaderboards; the ruleset and options are stored with the match', async () => {
  const [a, b, c] = await Promise.all(['Ngozi', 'Tunde', 'Classic Carl'].map(guest));
  const [ca, cb, cc] = await Promise.all([a, b, c].map((x) => client(x.token)));
  assert.equal((await emit(cc, 'queue:join', { game: 'ludo' })).matched, false);
  assert.equal((await emit(ca, 'queue:join', { game: 'ludo', ruleset: 'naija', rules: { dice: 1 } })).matched, false); // never paired with classic
  const m = await emit(cb, 'queue:join', { game: 'ludo', ruleset: 'naija' });
  assert.equal(m.matched, true);
  const s = await ca.next((x) => x.code === m.code && x.status === 'playing');
  assert.equal(s.config.ruleset, 'naija');
  assert.deepEqual(s.config.rules, RATED_NAIJA); // rated options are fixed, whatever was sent
  assert.equal(s.state.seed, ''); // dice stay secret
  ca.emit('game:resign', { code: m.code });
  const end = await cb.next((x) => x.code === m.code && x.result?.ratingDelta);
  const board = async (k: string) => (await (await fetch(`${base}/api/leaderboard/${k}`)).json()).map((r: any) => r.name);
  assert.deepEqual(await board('ludo:naija'), ['Tunde', 'Ngozi']);
  assert.ok(!(await board('ludo')).includes('Tunde'));
  const rec = await (await fetch(`${base}/api/matches/${end.matchId}`)).json();
  assert.deepEqual([rec.config.ruleset, rec.config.rules], ['naija', RATED_NAIJA]);
  cc.emit('queue:leave');
});

test('a guest can read the rules before taking a seat', async () => {
  const [a, b] = await Promise.all(['Peek host', 'Peek guest'].map(guest));
  const [ca, cb] = await Promise.all([a, b].map((x) => client(x.token)));
  const { code } = await emit(ca, 'room:create', { game: 'checkers', config: { ruleset: 'nigerian', rules: { onePieceLoses: true } } });
  const p = await emit(cb, 'room:peek', { code });
  assert.equal(p.seated, false);
  assert.equal(p.snapshot.status, 'lobby');
  assert.equal(p.snapshot.seats[1], null);
  assert.deepEqual(p.snapshot.config, { ruleset: 'nigerian', rules: { menCaptureBackward: true, onePieceLoses: true } });
  assert.equal((await emit(cb, 'room:join', { code })).snapshot.status, 'playing');
  assert.equal((await emit(cb, 'room:peek', { code })).seated, true);
});

test('regional matches: both clients see the same states, illegal and out-of-turn moves are refused, reconnecting restores everything', async () => {
  const { engineFor, hash32 } = await import('@kavren/engine');
  for (const [game, config, bad] of [
    ['checkers', { ruleset: 'nigerian', rules: { menCaptureBackward: false, onePieceLoses: true } }, ['32-23', '20-25', 'c3-d4', 'r']],
    ['ludo', { ruleset: 'naija', players: 2, rules: { dice: 1, blockades: true, killToGoHome: true, mustCapture: true } }, ['a0', 'p', 'm0', 'a9']],
    ['ludo', { ruleset: 'naija', players: 2, rules: { dice: 2 } }, ['a0b0', 'a0', 'p', '32-28']],
    ['ludo', { ruleset: 'naija', players: 3, rules: {} }, ['a4', 'p']],
  ] as const) {
    const seats = (config as any).players ?? 2;
    const people = await Promise.all(['A', 'B', 'C'].slice(0, seats).map((n) => guest(`${n} ${game}`)));
    const b = people[1];
    const c = await Promise.all(people.map((x) => client(x.token)));
    const { code } = await emit(c[0], 'room:create', { game, config });
    let snap: any;
    for (const x of c.slice(1)) snap = (await emit(x, 'room:join', { code })).snapshot;
    assert.equal(snap.status, 'playing');
    const e = engineFor(game, snap.config);
    for (const action of bad) assert.ok((await emit(c[0], 'game:action', { code, action, seq: snap.seq })).error, `${action} accepted`);
    assert.ok((await emit(c[1], 'game:action', { code, action: e.encode(e.legalActions(snap.state)[0]), seq: snap.seq })).error, 'wrong player accepted');
    for (let n = 0; n < 60 && snap.status === 'playing'; n++) {
      const l = e.legalActions(snap.state).map((x: any) => e.encode(x));
      const seq = snap.seq;
      const r = await emit(c[snap.toAct], 'game:action', { code, action: l[hash32(`${game}${n}`) % l.length], seq });
      assert.equal(r.error, undefined);
      const seen = await Promise.all(c.map((s) => s.next((z) => z.code === code && z.seq > seq)));
      for (const x of seen) assert.deepEqual(x.state, seen[0].state);
      snap = seen[0];
      if (n === 30 && snap.status === 'playing') {
        c[1].disconnect();
        c[1] = await client(b.token);
        const back = (await emit(c[1], 'room:join', { code })).snapshot;
        assert.deepEqual([back.state, back.config], [snap.state, snap.config]);
        assert.equal(back.config.ruleset, config.ruleset);
        for (const [k, v] of Object.entries(config.rules)) assert.equal(back.config.rules[k], v);
        snap = back;
      }
    }
    c[0].emit('game:resign', { code });
  }
});

test('Naija Ludo: reconnecting mid-turn keeps the die that is left, the houses and how tokens finished; the match replays', async () => {
  const { ludoNaija, hash32, replay, TAKEN, HOME } = await import('@kavren/engine');
  const people = await Promise.all(['Mid A', 'Mid B'].map(guest));
  const c = await Promise.all(people.map((x) => client(x.token)));
  const { code } = await emit(c[0], 'room:create', { game: 'ludo', config: { ruleset: 'naija', players: 2 } });
  let snap = (await emit(c[1], 'room:join', { code })).snapshot;
  assert.deepEqual([snap.state.owners, snap.state.colours, snap.seatLabels], [[0, 1, 0, 1], ['red', 'green', 'yellow', 'blue'], ['Red + Yellow', 'Green + Blue']]);
  let midTurn = 0, afterCapture = 0;
  for (let n = 0; snap.status === 'playing'; n++) {
    assert.ok(n < 5000);
    const s = snap.state, seat = snap.toAct, seq = snap.seq;
    if (s.dice && s.used.includes(true) && (midTurn < 2 || (s.captured && afterCapture < 2))) {
      // One die is left: the player drops out and comes back, then tries to cheat before playing on.
      midTurn++;
      if (s.captured) afterCapture++;
      c[seat].disconnect();
      c[seat] = await client(people[seat].token);
      const back = (await emit(c[seat], 'room:join', { code })).snapshot;
      assert.deepEqual(back.state, s);
      assert.equal(back.toAct, seat);
      const spent = s.used[0] ? 'a' : 'b';
      for (const bad of ['r', 'p', `${spent}0`, `${spent}7`]) assert.ok((await emit(c[seat], 'game:action', { code, action: bad, seq })).error, `${bad} accepted mid-turn`);
    }
    const l = ludoNaija.legalActions(s);
    // Prefer captures, so the game has some.
    const take = l.find((a) => /^[ab]/.test(a) && ludoNaija.apply({ ...s, seed: 'x' }, a).capture !== s.capture);
    const r = await emit(c[seat], 'game:action', { code, action: take ?? l[hash32(`mid${n}`) % l.length], seq });
    assert.equal(r.error, undefined);
    const [x, y] = await Promise.all(c.map((z) => z.next((q) => q.code === code && q.seq > seq)));
    assert.deepEqual(x.state, y.state);
    snap = x;
  }
  assert.ok(midTurn >= 2 && afterCapture >= 1, `${midTurn} mid-turn reconnects, ${afterCapture} after a capture`);
  await new Promise((r) => setTimeout(r, 300));
  const rec = await (await fetch(`${base}/api/matches/${snap.matchId}`)).json();
  const end = replay(ludoNaija, { game: 'ludo', config: rec.config, seed: rec.seed, actions: rec.actions }).at(-1)!;
  assert.deepEqual([end.tokens, end.owners], [snap.state.tokens, snap.state.owners]);
  const won = end.tokens.filter((_, h) => end.owners[h] === rec.winners[0]).flat();
  assert.equal(won.length, 8);
  assert.ok(won.every((p) => p === HOME || p === TAKEN) && won.includes(TAKEN));
});

test('unknown or closed rulesets are refused; no ruleset means the default', async () => {
  const ca = await client((await guest('Flag')).token);
  assert.match((await emit(ca, 'room:create', { game: 'ludo', config: { ruleset: 'english' } })).error, /unknown ruleset/);
  process.env.RULESETS_ALL = '0';
  assert.match((await emit(ca, 'queue:join', { game: 'checkers', ruleset: 'international' })).error, /not open yet/);
  process.env.RULESETS_ALL = '1';
  const { code } = await emit(ca, 'room:create', { game: 'checkers' });
  const { snapshot } = await emit(ca, 'room:join', { code });
  assert.deepEqual([snapshot.config, snapshot.seatLabels], [{ ruleset: 'english' }, ['Red', 'White']]);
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

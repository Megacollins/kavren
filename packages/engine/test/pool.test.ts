import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pool, poolShoot as shoot, encodePool, decodePool, simulate, rack, TABLE, BALL_R as R, IllegalAction, replay, type PoolState, type Ball } from '../src/index.ts';

const shot = (dx: number, dy: number, power = 0.5, side = 0, vert = 0) => ({ dx, dy, power, side, vert });
const at = (balls: Ball[], extra: Partial<PoolState> = {}): PoolState => ({ ...pool.init({}, 's'), balls, ballInHand: null, broken: true, ...extra });

test('rack: 16 balls, no overlaps, 8 in the middle of the third row', () => {
  const b = rack();
  assert.equal(b.length, 16);
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++) assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) >= 2 * R - 1e-9);
  const eight = b.find((x) => x.n === 8)!;
  assert.ok(Math.abs(eight.y - TABLE.W / 2) < 1e-9);
});

test('simulation is deterministic and the balls come to rest', () => {
  const a = simulate(rack(), shot(1, 0.003, 1));
  const b = simulate(rack(), shot(1, 0.003, 1));
  assert.deepEqual(a.balls, b.balls);
  assert.deepEqual(a.events, b.events);
  assert.ok(a.duration < 25, `rested after ${a.duration}s`);
  assert.equal(a.events.firstContact, 1);
});

test('a straight shot pots the ball in the corner pocket', () => {
  // Object ball on the diagonal towards the far-right corner, cue behind it on the same line.
  const ob = { n: 3, x: 2.2, y: 1.0, on: true };
  const dx = TABLE.L - ob.x, dy = TABLE.W - ob.y;
  const cue = { n: 0, x: ob.x - dx * 1.5, y: ob.y - dy * 1.5, on: true };
  const r = simulate([cue, ob], shot(dx, dy, 0.35));
  assert.deepEqual(r.events.pocketed.filter((n) => n !== 0), [3]);
});

test('draw pulls the cue ball back, follow pushes it on', () => {
  const ob = { n: 3, x: 1.6, y: 0.635, on: true };
  const cue = { n: 0, x: 1.42, y: 0.635, on: true };
  const stun = simulate([cue, ob], shot(1, 0, 0.2, 0, 0)).balls[0].x;
  const draw = simulate([cue, ob], shot(1, 0, 0.2, 0, -0.45)).balls[0].x;
  const follow = simulate([cue, ob], shot(1, 0, 0.2, 0, 0.45)).balls[0].x;
  assert.ok(draw < stun - 0.05, `draw ${draw} vs stun ${stun}`);
  assert.ok(follow > stun + 0.05, `follow ${follow} vs stun ${stun}`);
});

test('action encoding round-trips', () => {
  const a = { place: { x: 0.5, y: 0.6 }, shot: shot(0.6, -0.8, 0.731, 0.2, -0.3) };
  const d = decodePool(encodePool(a));
  assert.equal(encodePool(d), encodePool(a));
  assert.throws(() => decodePool('s:-;0,0;500;0,0'), IllegalAction);
});

test('break must be taken from the kitchen; scratch gives ball in hand', () => {
  const s = pool.init({}, 's');
  assert.throws(() => pool.apply(s, encodePool({ place: { x: 1.5, y: 0.6 }, shot: shot(1, 0) })), IllegalAction);
  assert.throws(() => pool.apply(s, encodePool({ place: null, shot: shot(1, 0) })), IllegalAction);
  // Scratch: shoot the cue ball straight into the near-left corner.
  const scratch = at([{ n: 0, x: 0.3, y: 0.3, on: true }, { n: 1, x: 2, y: 1, on: true }, { n: 8, x: 2, y: 0.3, on: true }]);
  const n = pool.apply(scratch, encodePool({ place: null, shot: shot(-1, -1, 0.5) }));
  assert.equal(n.last!.foul, 'scratch');
  assert.equal(n.turn, 1);
  assert.equal(n.ballInHand, 'anywhere');
  assert.ok(n.balls.find((b) => b.n === 0)!.on, 'cue ball returned to the table');
});

test('wrong ball first is a foul once groups are set', () => {
  const s = at([{ n: 0, x: 1.0, y: 0.635, on: true }, { n: 9, x: 1.5, y: 0.635, on: true }, { n: 2, x: 2.3, y: 0.2, on: true }, { n: 8, x: 2.3, y: 1.0, on: true }], { groups: ['solids', 'stripes'] });
  const n = pool.apply(s, encodePool({ place: null, shot: shot(1, 0, 0.3) }));
  assert.equal(n.last!.foul, 'hit the 9 first');
  assert.equal(n.ballInHand, 'anywhere');
});

test('potting your group keeps the turn; the 8 after clearing wins; the 8 early loses', () => {
  const pot = (n: number, groups: PoolState['groups'], others: Ball[] = []) => {
    const ob = { n, x: 2.2, y: 1.0, on: true };
    const dx = TABLE.L - ob.x, dy = TABLE.W - ob.y;
    return at([{ n: 0, x: ob.x - dx * 1.5, y: ob.y - dy * 1.5, on: true }, ob, ...others], { groups });
  };
  const keep = pool.apply(pot(3, ['solids', 'stripes'], [{ n: 8, x: 0.5, y: 0.2, on: true }, { n: 12, x: 0.6, y: 1.0, on: true }]), encodePool({ place: null, shot: shot(0.34, 0.27, 0.55, 0, -0.4) }));
  assert.equal(keep.turn, 0);
  assert.deepEqual(keep.last, { foul: null, pocketed: [3], kept: true });

  const win = pool.apply(pot(8, ['solids', 'stripes'], [{ n: 12, x: 0.6, y: 1.0, on: true }]), encodePool({ place: null, shot: shot(0.34, 0.27, 0.55, 0, -0.4) }));
  assert.deepEqual(pool.outcome(win), { over: true, winners: [0], reason: '8-ball pocketed' });

  const lose = pool.apply(pot(8, ['solids', 'stripes'], [{ n: 2, x: 0.6, y: 1.0, on: true }]), encodePool({ place: null, shot: shot(0.34, 0.27, 0.55, 0, -0.4) }));
  assert.equal(pool.outcome(lose).over, true);
  assert.deepEqual(pool.outcome(lose).winners, [1]);
});

test('open table: first legal pot assigns groups', () => {
  const ob = { n: 11, x: 2.2, y: 1.0, on: true };
  const dx = TABLE.L - ob.x, dy = TABLE.W - ob.y;
  const s = at([{ n: 0, x: ob.x - dx * 1.5, y: ob.y - dy * 1.5, on: true }, ob, { n: 8, x: 0.5, y: 0.2, on: true }, { n: 1, x: 0.6, y: 1.0, on: true }]);
  const n = pool.apply(s, encodePool({ place: null, shot: shot(dx, dy, 0.55, 0, -0.4) }));
  assert.deepEqual(n.groups, ['stripes', 'solids']);
  assert.equal(n.turn, 0);
});

test('a full break replays exactly from its record', () => {
  const brk = encodePool({ place: { x: 0.6, y: 0.62 }, shot: shot(1, 0.01, 1) });
  const states = replay(pool, { game: 'pool', config: {}, seed: 's', actions: [brk] });
  assert.deepEqual(states[1], pool.apply(pool.init({}, 's'), brk));
  assert.equal(states[1].broken, true);
});

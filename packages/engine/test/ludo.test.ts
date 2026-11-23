import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ludo, die, replay, IllegalAction, HOME, type LudoState } from '../src/index.ts';

const at = (s: Partial<LudoState>): LudoState => ({ ...ludo.init({ players: 2 }, 'seed'), ...s });

test('dice are deterministic and fair-looking', () => {
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 6000; i++) counts[die('abc', i) - 1]++;
  for (const c of counts) assert.ok(c > 850 && c < 1150, `count ${c}`);
  assert.equal(die('abc', 5), die('abc', 5));
});

test('2 players use opposite colours; first action is a roll', () => {
  const s = ludo.init({ players: 2 }, 'x');
  assert.deepEqual(s.colours, ['red', 'yellow']);
  assert.deepEqual(ludo.legalActions(s), [{ t: 'roll' }]);
});

test('needs a six to leave the yard; otherwise pass', () => {
  const s = at({ roll: 4 });
  assert.deepEqual(ludo.legalActions(s), [{ t: 'pass' }]);
  const n = ludo.apply(s, { t: 'pass' });
  assert.equal(n.turn, 1);
  const six = at({ roll: 6 });
  assert.deepEqual(ludo.legalActions(six).map(ludo.encode), ['m0', 'm1', 'm2', 'm3']);
  const out = ludo.apply(six, { t: 'move', token: 0 });
  assert.equal(out.tokens[0][0], 0);
  assert.equal(out.turn, 0, 'a six earns another roll');
});

test('capture sends the opponent home and earns a roll; safe squares protect', () => {
  // Red token at progress 3 (abs 3); yellow token at its progress 31 (abs (26+31)%52 = 5).
  const s = at({ tokens: [[3, -1, -1, -1], [31, -1, -1, -1]], roll: 2 });
  const n = ludo.apply(s, { t: 'move', token: 0 });
  assert.equal(n.tokens[1][0], -1);
  assert.equal(n.turn, 0);
  // Yellow on abs 8 (a star, progress 34): red landing there does not capture.
  const safe = at({ tokens: [[5, -1, -1, -1], [34, -1, -1, -1]], roll: 3 });
  const m = ludo.apply(safe, { t: 'move', token: 0 });
  assert.equal(m.tokens[1][0], 34);
  assert.equal(m.turn, 1);
});

test('exact roll needed to finish; home earns a roll; all home wins', () => {
  const s = at({ tokens: [[54, HOME, HOME, HOME], [-1, -1, -1, -1]], roll: 3 });
  assert.deepEqual(ludo.legalActions(s), [{ t: 'pass' }]);
  const w = at({ tokens: [[54, HOME, HOME, HOME], [-1, -1, -1, -1]], roll: 2 });
  const done = ludo.apply(w, { t: 'move', token: 0 });
  assert.deepEqual(ludo.outcome(done), { over: true, winners: [0], reason: 'all tokens home' });
  assert.equal(ludo.toAct(done), null);
});

test('three sixes in a row forfeit the turn', () => {
  // Find a seed whose first three rolls are sixes is impractical; drive the counter directly.
  const s = at({ sixes: 2 });
  const seed = [...Array(2000).keys()].map(String).find((k) => die(k, 0) === 6)!;
  const n = ludo.apply({ ...s, seed, rolls: 0 }, { t: 'roll' });
  assert.equal(n.turn, 1);
  assert.equal(n.roll, null);
});

test('illegal actions are rejected; replay is exact', () => {
  const s = ludo.init({ players: 4 }, 'game-7');
  assert.throws(() => ludo.apply(s, { t: 'move', token: 0 }), IllegalAction);
  // Play 300 actions taking the first legal action each time, then replay from the record.
  let x = s;
  const actions: string[] = [];
  for (let i = 0; i < 300 && !ludo.outcome(x).over; i++) {
    const a = ludo.legalActions(x)[0];
    actions.push(ludo.encode(a));
    x = ludo.apply(x, a);
  }
  const states = replay(ludo, { game: 'ludo', config: { players: 4 }, seed: 'game-7', actions });
  assert.deepEqual(states[states.length - 1], x);
});

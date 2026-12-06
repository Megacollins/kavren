import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ludoNaija, naijaPlans, encodePlan, NAIJA_RATED, engineFor, ratingKey, HOME, replay, hash32, die, type NaijaState } from '../src/index.ts';

const st = (x: Partial<NaijaState>): NaijaState => ({ ...ludoNaija.init({ ruleset: 'naija', players: 2 }, 'seed'), ...x });
const legal = (s: NaijaState) => ludoNaija.legalActions(s).sort();
const Y = -1;

test('leaving the yard needs a real 6; the sum never counts', () => {
  assert.deepEqual(legal(st({ dice: [4, 2] })), ['p']);
  assert.deepEqual(legal(st({ dice: [5, 1] })), ['p']);
  assert.deepEqual(legal(st({ dice: [3, 3] })), ['p']);
  // 6 and 4: the 6 brings a token out, then the 4 must be played on that token.
  assert.deepEqual(legal(st({ dice: [6, 4] })), ['a0b0', 'a1b1', 'a2b2', 'a3b3']);
  const s = ludoNaija.apply(st({ dice: [6, 4] }), 'a2b2');
  assert.deepEqual(s.tokens[0], [Y, Y, 4, Y]);
  // Double 6: two tokens out, or one out and six along.
  const d = st({ dice: [6, 6] });
  assert.ok(legal(d).includes('a0b1') && legal(d).includes('a0b0'));
  assert.deepEqual(ludoNaija.apply(d, 'a0b1').tokens[0], [0, 0, Y, Y]);
  assert.deepEqual(ludoNaija.apply(d, 'a0b0').tokens[0], [6, Y, Y, Y]);
});

test('the dice can be split or stacked, in either order', () => {
  const s = st({ dice: [3, 5], tokens: [[10, 20, HOME, HOME], [Y, Y, Y, Y]] });
  assert.deepEqual(legal(s), ['a0b0', 'a0b1', 'a1b0', 'a1b1', 'b0a0', 'b0a1', 'b1a0', 'b1a1']);
  assert.deepEqual(ludoNaija.apply(s, 'a0b1').tokens[0], [13, 25, HOME, HOME]);
  assert.deepEqual(ludoNaija.apply(s, 'a1b0').tokens[0], [15, 23, HOME, HOME]);
  assert.deepEqual(ludoNaija.apply(s, 'b0a0').tokens[0], [18, 20, HOME, HOME]);
});

test('both dice must be used when possible, even if only one order allows it', () => {
  // One token in play at 52: the 4 takes it home, the 2 leaves it at 54, where the 4 no longer fits.
  const s = st({ dice: [4, 2], tokens: [[52, 10, HOME, HOME], [Y, Y, Y, Y]] });
  assert.ok(legal(s).every((a) => a.length === 4));
  // Only the 6 first makes the 1 playable.
  const t = st({ dice: [1, 6], tokens: [[Y, HOME, HOME, HOME], [Y, Y, Y, Y]] });
  assert.deepEqual(legal(t), ['b0a0']);
  assert.throws(() => ludoNaija.apply(t, 'b0'), /cannot be played/);
});

test('one playable die is played, none passes, and passing is refused when a move exists', () => {
  const one = st({ dice: [5, 2], tokens: [[53, HOME, HOME, HOME], [Y, Y, Y, Y]] });
  assert.deepEqual(legal(one), ['b0']);
  assert.throws(() => ludoNaija.apply(one, 'p'), /available/);
  // Either die fits but not both: the player chooses.
  assert.deepEqual(legal(st({ dice: [3, 2], tokens: [[52, HOME, HOME, HOME], [Y, Y, Y, Y]] })), ['a0', 'b0']);
  const none = st({ dice: [5, 4], tokens: [[54, HOME, HOME, HOME], [Y, Y, Y, Y]] });
  assert.deepEqual(legal(none), ['p']);
  assert.equal(ludoNaija.apply(none, 'p').turn, 1);
});

test('home needs the exact number on a die, and winning with one die ends the game', () => {
  const s = st({ dice: [2, 6], tokens: [[54, HOME, HOME, HOME], [Y, Y, Y, Y]] });
  assert.deepEqual(legal(s), ['a0']);
  const won = ludoNaija.apply(s, 'a0');
  assert.deepEqual(ludoNaija.outcome(won), { over: true, winners: [0], reason: 'all tokens home' });
  assert.equal(ludoNaija.toAct(won), null);
  // 2 then 4 on one token reaches home from 50; the sum is fine because each die is played on its own.
  assert.equal(ludoNaija.apply(st({ dice: [2, 4], tokens: [[50, 3, HOME, HOME], [Y, Y, Y, Y]] }), 'a0b0').tokens[0][0], HOME);
});

test('captures happen on each landing, including the middle of a stacked move', () => {
  // Yellow starts at 26: progress p is absolute (26 + p) % 52. Red on 10; yellow on absolute 13 and 18.
  const s = st({ dice: [3, 5], tokens: [[10, Y, Y, Y], [39, 44, Y, Y]] });
  const n = ludoNaija.apply(s, 'a0b0');
  assert.deepEqual(n.tokens, [[18, Y, Y, Y], [Y, Y, Y, Y]]);
  assert.equal(naijaPlans(s).find((p) => encodePlan(p) === 'a0b0')!.captured.length, 2);
  assert.deepEqual(ludoNaija.apply(s, 'b0a0').tokens[1], [39, Y, Y, Y]); // lands on 15 then 18
});

test('house rules: safe squares', () => {
  const tokens = [[5, Y, Y, Y], [34, Y, Y, Y]]; // yellow on absolute 8, a star square
  assert.equal(ludoNaija.apply(st({ dice: [3, 1], tokens }), 'a0b0').tokens[1][0], Y);
  const safe = st({ dice: [3, 1], tokens, rules: { ...NAIJA_RATED, safeSquares: true } });
  assert.equal(ludoNaija.apply(safe, 'a0b0').tokens[1][0], 34);
});

test('house rules: which rolls earn another turn', () => {
  const tokens = [[10, 20, Y, Y], [Y, Y, Y, Y]];
  const turn = (dice: [number, number], rules = {}) => ludoNaija.apply(st({ dice, tokens, rules: { ...NAIJA_RATED, ...rules } }), 'a0b1').turn;
  assert.equal(turn([6, 6]), 0);
  assert.equal(turn([6, 3]), 1);
  assert.equal(turn([6, 3], { extraRoll: 'six' }), 0);
  assert.equal(turn([3, 4], { extraRoll: 'six' }), 1);
  assert.equal(turn([6, 6], { extraRoll: 'none' }), 1);
  const hit = { dice: [3, 5] as [number, number], tokens: [[10, 20, Y, Y], [39, Y, Y, Y]] };
  assert.equal(ludoNaija.apply(st(hit), 'a0b1').turn, 1);
  assert.equal(ludoNaija.apply(st({ ...hit, rules: { ...NAIJA_RATED, extraOnCapture: true } }), 'a0b1').turn, 0);
});

test('bad input is refused and unknown house rules fall back to the rated set', () => {
  for (const t of ['x', 'a4', 'a0a1', 'm0', 'a0b0a1', '']) assert.throws(() => ludoNaija.decode(t));
  assert.throws(() => ludoNaija.apply(st({}), 'a0'), /roll first/);
  assert.throws(() => ludoNaija.apply(st({ dice: [1, 2] }), 'r'), /already/);
  assert.deepEqual(ludoNaija.init({ ruleset: 'naija', rules: { extraRoll: 'always', safeSquares: 'yes' } as any }, 's').rules, NAIJA_RATED);
});

test('rulesets pick the engine and the rating key; old configs keep the classic game', () => {
  assert.equal(engineFor('ludo', { ruleset: 'naija' }), ludoNaija);
  assert.notEqual(engineFor('ludo', { players: 2 } as any), ludoNaija);
  assert.equal(ratingKey('ludo', { ruleset: 'naija' }), 'ludo:naija');
  assert.equal(ratingKey('ludo', {}), 'ludo');
  assert.equal(ratingKey('ludo', { ruleset: 'classic' }), 'ludo');
  assert.equal(ratingKey('chess', { ruleset: 'naija' }), 'chess');
});

test('fuzz: 2-4 player games under every house rule stay legal, finish, and replay exactly', () => {
  let games = 0;
  for (const players of [2, 3, 4] as const)
    for (const extraRoll of ['none', 'six', 'double-six'] as const)
      for (const flag of [false, true])
        for (let g = 0; g < 4; g++) {
          const config = { ruleset: 'naija' as const, players, rules: { extraRoll, extraOnCapture: flag, safeSquares: !flag } };
          const seed = `fuzz-${players}-${extraRoll}-${flag}-${g}`;
          let s = ludoNaija.init(config, seed);
          const actions: string[] = [];
          while (ludoNaija.toAct(s) !== null) {
            const l = ludoNaija.legalActions(s);
            assert.ok(l.length > 0);
            const a = l[hash32(`${seed}/${actions.length}`) % l.length];
            const before = s;
            s = ludoNaija.apply(s, ludoNaija.decode(a));
            actions.push(a);
            if (a === 'r') assert.deepEqual(s.dice, [die(seed, before.rolls), die(seed, before.rolls + 1)]);
            assert.ok(s.tokens.flat().every((p) => p >= -1 && p <= HOME));
            assert.ok(actions.length < 20_000, 'game does not end');
          }
          assert.equal(ludoNaija.outcome(s).winners.length, 1);
          assert.deepEqual(replay(ludoNaija, { game: 'ludo', config, seed, actions }).at(-1), s);
          games++;
        }
  assert.equal(games, 72);
});

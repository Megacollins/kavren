import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ludoNaija as naija, naijaPlans, encodePlan, naijaSquare, NAIJA_RATED, LAP, HOME, engineFor, ratingKey, rulesConfig, rulesOf, replay, hash32, die, type NaijaRules, type NaijaState } from '../src/index.ts';

const Y = -1;
const REST = [Y, Y, Y, Y];
/** Red is seat 0 (its track squares are the absolute ones); yellow is seat 1, starting on square 26. */
const yellowOn = (sq: number) => (sq - 26 + 52) % 52;
const st = (x: Partial<Omit<NaijaState, 'rules'>> & { rules?: Partial<NaijaRules> }, players: 2 | 3 | 4 = 2): NaijaState => {
  const s = naija.init({ ruleset: 'naija', players, rules: x.rules }, 'seed');
  return { ...s, ...x, rules: s.rules };
};
const legal = (s: NaijaState) => naija.legalActions(s).sort();
const one = (rules: Partial<NaijaRules> = {}) => ({ dice: 1 as const, ...rules });

test('two dice: coming out needs a real 6; the sum never counts', () => {
  for (const dice of [[4, 2], [5, 1], [3, 3]]) assert.deepEqual(legal(st({ dice })), ['p']);
  assert.deepEqual(legal(st({ dice: [6, 4] })), ['a0b0', 'a1b1', 'a2b2', 'a3b3']);
  assert.deepEqual(naija.apply(st({ dice: [6, 4] }), 'a2b2').tokens[0], [Y, Y, 4, Y]);
  assert.deepEqual(naija.apply(st({ dice: [6, 6] }), 'a0b1').tokens[0], [0, 0, Y, Y]);
  assert.deepEqual(naija.apply(st({ dice: [6, 6] }), 'a0b0').tokens[0], [6, Y, Y, Y]);
});

test('two dice: split or stacked, in either order', () => {
  const s = st({ dice: [3, 5], tokens: [[10, 20, HOME, HOME], REST] });
  assert.deepEqual(legal(s), ['a0b0', 'a0b1', 'a1b0', 'a1b1', 'b0a0', 'b0a1', 'b1a0', 'b1a1']);
  assert.deepEqual(naija.apply(s, 'a0b1').tokens[0], [13, 25, HOME, HOME]);
  assert.deepEqual(naija.apply(s, 'a1b0').tokens[0], [15, 23, HOME, HOME]);
  assert.deepEqual(naija.apply(s, 'b0a0').tokens[0], [18, 20, HOME, HOME]);
});

test('two dice: both must be used when possible, else the one that can be, else the turn passes', () => {
  const t = st({ dice: [1, 6], tokens: [[Y, HOME, HOME, HOME], REST] });
  assert.deepEqual(legal(t), ['b0a0']); // only 6 first makes the 1 playable
  assert.throws(() => naija.apply(t, 'b0'), /not allowed/);
  const single = st({ dice: [5, 2], tokens: [[53, HOME, HOME, HOME], REST] });
  assert.deepEqual(legal(single), ['b0']);
  assert.throws(() => naija.apply(single, 'p'), /available/);
  assert.deepEqual(legal(st({ dice: [3, 2], tokens: [[52, HOME, HOME, HOME], REST] })), ['a0', 'b0']); // either fits, not both
  const none = st({ dice: [5, 4], tokens: [[54, HOME, HOME, HOME], REST] });
  assert.deepEqual(legal(none), ['p']);
  assert.equal(naija.apply(none, 'p').turn, 1);
});

test('one die: a 6 comes out and rolls again; other numbers move one token', () => {
  assert.deepEqual(legal(st({ dice: [5], rules: one() })), ['p']);
  const six = st({ dice: [6], rules: one(), tokens: [[Y, 10, HOME, HOME], REST] });
  assert.deepEqual(legal(six), ['a0', 'a1']);
  const n = naija.apply(six, 'a0');
  assert.deepEqual([n.tokens[0][0], n.turn, n.again], [0, 0, true]);
  assert.equal(naija.apply(st({ dice: [4], rules: one(), tokens: [[10, Y, Y, Y], REST] }), 'a0').turn, 1);
  const r = naija.apply(st({ rules: one() }), 'r');
  assert.equal(r.dice!.length, 1);
  assert.equal(r.rolls, 1);
});

test('extra turns: double 6 with two dice, not a single 6; a capture with either', () => {
  const tokens = [[10, 20, Y, Y], REST];
  assert.equal(naija.apply(st({ dice: [6, 6], tokens }), 'a0b1').turn, 0);
  assert.equal(naija.apply(st({ dice: [6, 3], tokens }), 'a0b1').turn, 1);
  const hit = [[10, 20, Y, Y], [yellowOn(12), Y, Y, Y]];
  const a = naija.apply(st({ dice: [2, 3], tokens: hit }), 'a0b1');
  assert.deepEqual([a.tokens[1][0], a.turn, a.again], [Y, 0, true]);
  assert.equal(naija.apply(st({ dice: [2], tokens: hit, rules: one() }), 'a0').turn, 0);
});

test('captures on each landing of a stacked turn; safe squares protect', () => {
  const s = st({ dice: [2, 5], tokens: [[10, Y, Y, Y], [yellowOn(12), yellowOn(17), Y, Y]] });
  assert.deepEqual(naija.apply(s, 'a0b0').tokens, [[17, Y, Y, Y], REST]);
  assert.deepEqual(naija.apply(s, 'b0a0').tokens[1], [yellowOn(12), Y, Y, Y]); // 5 then 2 lands on 15 and 17, missing 12
  for (const sq of [8, 13, 21]) {
    const n = naija.apply(st({ dice: [3], rules: one(), tokens: [[sq - 3, Y, Y, Y], [yellowOn(sq), Y, Y, Y]] }), 'a0');
    assert.equal(n.tokens[1][0], yellowOn(sq));
    assert.equal(n.turn, 1); // no capture, no extra roll
  }
});

test('home needs the exact number; the last token home wins even with a die unused', () => {
  const s = st({ dice: [2, 6], tokens: [[54, HOME, HOME, HOME], REST] });
  assert.deepEqual(legal(s), ['a0']);
  const won = naija.apply(s, 'a0');
  assert.deepEqual(naija.outcome(won), { over: true, winners: [0], reason: 'all tokens home' });
  assert.equal(naija.toAct(won), null);
  assert.deepEqual(legal(st({ dice: [3], rules: one(), tokens: [[54, HOME, HOME, HOME], REST] })), ['p']);
  assert.equal(naija.apply(st({ dice: [2], rules: one(), tokens: [[54, 3, HOME, HOME], REST] }), 'a0').tokens[0][0], HOME);
});

test('option: blockades cannot be passed or landed on, but do not block their own colour', () => {
  const tokens = [[10, HOME, HOME, HOME], [yellowOn(15), yellowOn(15), Y, Y]];
  const on = { blockades: true };
  assert.deepEqual(legal(st({ dice: [5], tokens, rules: one(on) })), ['p']); // landing
  assert.deepEqual(legal(st({ dice: [6], tokens, rules: one(on) })), ['p']); // passing
  assert.deepEqual(legal(st({ dice: [4], tokens, rules: one(on) })), ['a0']);
  assert.deepEqual(legal(st({ dice: [5, 2], tokens, rules: on })), ['b0']);
  assert.equal(naija.apply(st({ dice: [5], tokens, rules: one() }), 'a0').tokens[1].filter((p) => p === Y).length, 4); // option off: both are taken
  assert.deepEqual(legal(st({ dice: [6], rules: one(on), tokens: [REST, [yellowOn(0), yellowOn(0), Y, Y]] })), ['p']); // on your start square
  assert.deepEqual(legal(st({ dice: [3], rules: one(on), tokens: [[10, 12, 12, HOME], REST] })), ['a0', 'a1', 'a2']);
  assert.deepEqual(legal(st({ dice: [5], rules: one(on), tokens: [[10, HOME, HOME, HOME], [yellowOn(15), Y, Y, Y]] })), ['a0']); // a single token is no blockade
});

test('option: no home without a kill; tokens go round again until then', () => {
  const on = { killToGoHome: true };
  const go = (from: number, n: number, kills = [false, false]) => naija.apply(st({ dice: [n], kills, tokens: [[from, Y, Y, Y], REST], rules: one({ ...on, threeSixes: false }) }), 'a0').tokens[0][0];
  assert.equal(go(48, 4), 0);
  assert.equal(go(48, 3), LAP);
  assert.equal(go(LAP, 2), 1);
  assert.equal(naijaSquare('red', LAP), 51);
  assert.equal(naijaSquare('yellow', LAP), 25);
  assert.equal(go(48, 4, [true, false]), 52);
  assert.equal(go(50, 6, [true, false]), HOME);
  assert.equal(go(LAP, 2, [true, false]), 1); // the home column is already behind it
  assert.equal(naija.apply(st({ dice: [4], tokens: [[48, Y, Y, Y], REST], rules: one() }), 'a0').tokens[0][0], 52); // option off
  // A capture with the first die opens the way for the second.
  const s = st({ dice: [2, 4], rules: on, tokens: [[10, 49, Y, Y], [yellowOn(12), Y, Y, Y]] });
  assert.equal(naija.apply(s, 'a0b1').tokens[0][1], 53);
  assert.equal(naija.apply(s, 'b1a0').tokens[0][1], 1);
  assert.deepEqual(naija.apply(s, 'a0b1').kills, [true, false]);
});

test('option: the third six in a row ends the turn and is not played', () => {
  const find = (n: 1 | 2) => [...Array(5000).keys()].find((i) => die('seed', i) === 6 && (n === 1 || die('seed', i + 1) === 6))!;
  for (const n of [1, 2] as const) {
    const rolls = find(n);
    const tokens = [[10, Y, Y, Y], REST];
    const s = naija.apply(st({ rolls, sixes: 2, again: true, tokens, rules: { dice: n, threeSixes: true } }), 'r');
    assert.deepEqual([s.turn, s.dice, s.sixes, s.tokens[0][0]], [1, null, 0, 10]);
    assert.deepEqual(s.lost, { seat: 0, dice: Array(n).fill(6) });
    const off = naija.apply(st({ rolls, sixes: 2, again: true, tokens, rules: { dice: n, threeSixes: false } }), 'r');
    assert.deepEqual([off.turn, off.dice!.length], [0, n]);
    assert.equal(naija.apply(st({ rolls, sixes: 1, tokens, rules: { dice: n, threeSixes: true } }), 'r').sixes, 2);
  }
  const other = [...Array(50).keys()].find((i) => die('seed', i) !== 6)!;
  assert.equal(naija.apply(st({ rolls: other, sixes: 2, rules: one({ threeSixes: true }) }), 'r').sixes, 0);
});

test('option: must capture when possible', () => {
  const tokens = [[10, 20, HOME, HOME], [yellowOn(12), Y, Y, Y]];
  assert.deepEqual(legal(st({ dice: [2], tokens, rules: one() })), ['a0', 'a1']);
  assert.deepEqual(legal(st({ dice: [2], tokens, rules: one({ mustCapture: true }) })), ['a0']);
  const two = st({ dice: [2, 3], tokens, rules: { mustCapture: true } });
  assert.ok(naijaPlans(two).every((p) => p.captured.length > 0));
  assert.throws(() => naija.apply(two, 'a1b1'), /not allowed/);
  assert.deepEqual(legal(st({ dice: [4], tokens, rules: one({ mustCapture: true }) })), ['a0', 'a1']); // nothing to take
});

test('option: a capturing token goes straight home', () => {
  const tokens = [[10, 20, HOME, HOME], [yellowOn(12), Y, Y, Y]];
  const n = naija.apply(st({ dice: [2], tokens, rules: one({ captureGoesHome: true }) }), 'a0');
  assert.deepEqual([n.tokens[0][0], n.turn], [HOME, 0]);
  const s = st({ dice: [2, 3], tokens, rules: { captureGoesHome: true } });
  assert.ok(!legal(s).includes('a0b0')); // it is home: the other die needs another token
  assert.deepEqual(naija.apply(s, 'a0b1').tokens[0], [HOME, 23, HOME, HOME]);
  const last = st({ dice: [2], tokens: [[10, HOME, HOME, HOME], [yellowOn(12), Y, Y, Y]], rules: one({ captureGoesHome: true }) });
  assert.equal(naija.outcome(naija.apply(last, 'a0')).over, true);
});

test('bad input is refused; options are cleaned; rated play is fixed', () => {
  for (const t of ['x', 'a4', 'a0a1', 'm0', 'a0b0a1', '']) assert.throws(() => naija.decode(t));
  assert.throws(() => naija.apply(st({}), 'a0'), /roll first/);
  assert.throws(() => naija.apply(st({ dice: [1, 2] }), 'r'), /already/);
  assert.equal(engineFor('ludo', { ruleset: 'naija' }), naija);
  assert.equal(ratingKey('ludo', { ruleset: 'naija' }), 'ludo:naija');
  assert.equal(ratingKey('ludo', {}), 'ludo');
  assert.deepEqual(rulesConfig('ludo', { ruleset: 'naija', rules: { dice: 7, blockades: 'yes', mustCapture: true } }).rules, { ...NAIJA_RATED, mustCapture: true });
  assert.deepEqual(rulesConfig('ludo', { ruleset: 'naija', rules: { dice: 1, mustCapture: true } }, true).rules, NAIJA_RATED);
  assert.equal(rulesConfig('ludo', {}).rules, undefined);
  const text = rulesOf('ludo', { ruleset: 'naija', rules: { dice: 1, blockades: true } }).join(' ');
  assert.ok(/one die/.test(text) && /blockade/.test(text) && !/without a kill/.test(text));
});

test('fuzz: 2-4 players, 1 and 2 dice, every mix of options: legal, finishing, replaying exactly', () => {
  const keys = ['blockades', 'killToGoHome', 'threeSixes', 'mustCapture', 'captureGoesHome'] as const;
  let games = 0, longest = 0;
  for (const dice of [1, 2] as const)
    for (let mix = 0; mix < 32; mix++)
      for (const players of [2, 3, 4] as const) {
        const rules = { dice, ...Object.fromEntries(keys.map((k, i) => [k, !!(mix & (1 << i))])) } as NaijaRules;
        const config = { ruleset: 'naija' as const, players, rules };
        const seed = `fuzz-${dice}-${mix}-${players}`;
        let s = naija.init(config, seed);
        const actions: string[] = [];
        while (naija.toAct(s) !== null) {
          const l = naija.legalActions(s);
          assert.ok(l.length > 0);
          if (s.dice && l[0] !== 'p') assert.deepEqual(naijaPlans(s).map(encodePlan), l);
          const a = l[hash32(`${seed}/${actions.length}`) % l.length];
          s = naija.apply(s, naija.decode(a));
          actions.push(a);
          assert.ok(s.tokens.flat().every((p) => Number.isInteger(p) && p >= -1 && p <= LAP));
          if (rules.killToGoHome) s.tokens.forEach((t, seat) => assert.ok(s.kills[seat] || t.every((p) => p <= 50 || p === LAP)));
          else assert.ok(s.tokens.flat().every((p) => p <= HOME));
          assert.ok(actions.length < 60_000, `${seed} does not end`);
        }
        longest = Math.max(longest, actions.length);
        assert.equal(naija.outcome(s).winners.length, 1);
        assert.deepEqual(replay(naija, { game: 'ludo', config, seed, actions }).at(-1), s);
        games++;
      }
  assert.equal(games, 192);
  assert.ok(longest < 30_000, `longest ${longest}`);
});

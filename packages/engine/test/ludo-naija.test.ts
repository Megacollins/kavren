import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ludoNaija as naija, naijaMoves, naijaPlans, naijaSquare, naijaSide, naijaDone, housesOf, tokenAt, tokenNo, encodeNaija, planActions, NAIJA_RATED, LAP, TAKEN, HOME, COLOURS, LUDO_START,
  engineFor, ludo, ratingKey, rulesConfig, rulesOf, replay, hash32, die, type Colour, type NaijaRules, type NaijaState,
} from '../src/index.ts';

const Y = -1;
const YARD = [Y, Y, Y, Y];
const DONE = [HOME, HOME, HOME, HOME];
/** Progress of a token of this house standing on an absolute track square (0-51; red starts on 0). */
const at = (c: Colour, sq: number) => { const r = (sq - LUDO_START[c] + 52) % 52; return r === 51 ? LAP : r; };

type Setup = { players?: 2 | 3 | 4; rules?: Partial<NaijaRules>; dice?: number[]; used?: boolean[] } & Partial<Record<Colour, number[]>> & Partial<Pick<NaijaState, 'kills' | 'turn' | 'sixes' | 'rolls' | 'again' | 'captured'>>;
/** A position. Houses not mentioned are all in their yard. */
function st({ players = 4, rules, red, green, yellow, blue, ...x }: Setup): NaijaState {
  const s = naija.init({ ruleset: 'naija', players, rules }, 'seed');
  const given = { red, green, yellow, blue };
  return { ...s, used: (x.dice ?? []).map(() => false), ...x, tokens: s.colours.map((c) => given[c] ?? YARD) };
}
const legal = (s: NaijaState) => naija.legalActions(s).sort();
const play = (s: NaijaState, ...a: string[]) => a.reduce((x, m) => naija.apply(x, naija.decode(m)), s);
const house = (s: NaijaState, c: Colour) => s.tokens[s.colours.indexOf(c)];
const one = (rules: Partial<NaijaRules> = {}) => ({ dice: 1 as const, ...rules });

// ---------------- dice ----------------

test('coming out needs a real 6 on a die; the sum never counts', () => {
  for (const dice of [[4, 2], [5, 1], [3, 3]]) assert.deepEqual(legal(st({ dice })), ['p']);
  const s = st({ dice: [6, 4] });
  assert.deepEqual(legal(s), ['a0', 'a1', 'a2', 'a3']);
  const t = play(s, 'a2');
  assert.deepEqual([t.dice, t.used, t.turn], [[6, 4], [true, false], 0]); // one die left
  assert.deepEqual(legal(t), ['b2']);
  assert.deepEqual(house(play(t, 'b2'), 'red'), [Y, Y, 4, Y]);
  assert.equal(play(t, 'b2').turn, 1);
});

test('each die is its own move: any token, either order, and it is used up', () => {
  const s = st({ dice: [3, 5], red: [10, 20, HOME, HOME] });
  assert.deepEqual(legal(s), ['a0', 'a1', 'b0', 'b1']);
  const t = play(s, 'b1');
  assert.deepEqual(legal(t), ['a0', 'a1']);
  assert.throws(() => play(t, 'b0'), /cannot be played/);
  assert.throws(() => play(t, 'r'), /already rolled/);
  assert.throws(() => play(t, 'p'), /available/);
  assert.deepEqual(house(play(t, 'a0'), 'red'), [13, 25, HOME, HOME]);
  assert.deepEqual(house(play(s, 'a0', 'b0'), 'red'), [18, 20, HOME, HOME]);
});

test('both dice are used when any order allows it; else the one that can be; else the turn passes', () => {
  assert.deepEqual(legal(st({ dice: [1, 6], red: [Y, HOME, HOME, HOME] })), ['b0']); // the 6 first makes the 1 playable
  const either = st({ dice: [3, 2], red: [52, HOME, HOME, HOME] });
  assert.deepEqual(legal(either), ['a0', 'b0']);
  const after = play(either, 'a0'); // 55: the 2 no longer fits and is forfeited
  assert.deepEqual([after.dice, after.turn], [null, 1]);
  const none = st({ dice: [5, 4], red: [54, HOME, HOME, HOME] });
  assert.deepEqual(legal(none), ['p']);
  assert.equal(play(none, 'p').turn, 1);
});

test('one die: a 6 comes out and rolls again', () => {
  assert.deepEqual(legal(st({ dice: [5], rules: one() })), ['p']);
  const n = play(st({ dice: [6], rules: one(), red: [Y, 10, HOME, HOME] }), 'a0');
  assert.deepEqual([house(n, 'red')[0], n.turn, n.again], [0, 0, true]);
  assert.equal(play(st({ dice: [4], rules: one(), red: [10, Y, Y, Y] }), 'a0').turn, 1);
  assert.equal(play(st({ rules: one() }), 'r').dice!.length, 1);
});

// ---------------- capture ----------------

test('a capture sends the opponent to its yard and finishes the capturing token at once', () => {
  const s = st({ dice: [2, 3], red: [10, 20, Y, Y], green: [at('green', 12), Y, Y, Y] });
  const t = play(s, 'a0');
  assert.deepEqual(house(t, 'green'), YARD);
  assert.deepEqual(house(t, 'red'), [TAKEN, 20, Y, Y]);
  assert.equal(naijaSquare('red', TAKEN), null); // off the board
  assert.deepEqual(t.capture, { house: 0, token: 0, victims: [{ house: 1, token: 0 }] });
  assert.deepEqual(t.kills, [true, false, false, false]);
});

test('the capture uses its die; the other is still played, and the bonus roll comes only after it', () => {
  const s = st({ dice: [2, 3], red: [10, 20, Y, Y], green: [at('green', 12), Y, Y, Y] });
  const t = play(s, 'a0');
  assert.deepEqual([t.dice, t.used, t.turn, t.again], [[2, 3], [true, false], 0, false]);
  assert.throws(() => play(t, 'r'), /already rolled/); // no bonus roll yet
  assert.deepEqual(legal(t), ['b1']); // the capturing token is finished and cannot use it
  const u = play(t, 'b1');
  assert.deepEqual([u.dice, u.turn, u.again, house(u, 'red')], [null, 0, true, [TAKEN, 23, Y, Y]]);
  assert.deepEqual(legal(u), ['r']);
  // The capture may equally come with the second die.
  const v = play(s, 'b1', 'a0');
  assert.deepEqual([v.turn, v.again, house(v, 'red')], [0, true, [TAKEN, 23, Y, Y]]);
});

test('a die that cannot be used after a capture is forfeited, then the bonus roll is given', () => {
  // The 2 captures on 12. The 5 cannot pass green's blockade on 15 before that, and afterwards no token can use it.
  const p = { red: [10, Y, HOME, HOME], green: [at('green', 12), at('green', 15), at('green', 15), Y] };
  const s = st({ ...p, dice: [2, 5], rules: { blockades: true } });
  assert.deepEqual(legal(s), ['a0']);
  const t = play(s, 'a0');
  assert.deepEqual([house(t, 'red'), t.dice, t.used, t.turn, t.again], [[TAKEN, Y, HOME, HOME], null, [], 0, true]);
});

test('a capture is always allowed, even when another play would use both dice', () => {
  const p = { red: [10, Y, HOME, HOME], green: [at('green', 12), Y, Y, Y], dice: [2, 5] };
  assert.deepEqual(legal(st(p)), ['a0', 'b0']); // take on 12 and forfeit the 5, or move 5 then 2
  assert.deepEqual([play(st(p), 'a0').dice, play(st(p), 'a0').again], [null, true]);
  assert.deepEqual(house(play(st(p), 'b0', 'a0'), 'red'), [17, Y, HOME, HOME]);
  assert.deepEqual(legal(st({ ...p, rules: { mustCapture: true } })), ['a0']);
  // Without a capture, a play that wastes a die is still refused.
  assert.deepEqual(legal(st({ dice: [1, 6], red: [Y, HOME, HOME, HOME] })), ['b0']);
});

test('two captures in one turn, or a capture with double 6, still give one bonus roll', () => {
  const s = st({ dice: [2, 3], red: [10, 20, Y, Y], green: [at('green', 12), at('green', 23), Y, Y] });
  const t = play(s, 'a0', 'b1');
  assert.deepEqual(house(t, 'red'), [TAKEN, TAKEN, Y, Y]);
  assert.deepEqual(house(t, 'green'), YARD);
  assert.deepEqual([t.turn, t.again, t.captured, t.dice], [0, true, false, null]);
  // The bonus is one ordinary roll: unless it earns another, the turn moves on.
  const quiet = [...Array(500).keys()].find((i) => die('seed', i) < 6 && die('seed', i + 1) < 6)!;
  let u = play({ ...t, rolls: quiet }, 'r');
  while (u.dice) u = play(u, legal(u)[0]);
  assert.equal(u.turn, 1);
  const six = play(st({ dice: [6, 6], red: [10, 20, HOME, HOME], green: [at('green', 16), Y, Y, Y] }), 'a0', 'b1');
  assert.deepEqual([six.turn, six.again, six.captured], [0, true, false]);
});

test('every opponent on the square goes back, and the capturing token finishes once', () => {
  const t = play(st({ dice: [5], rules: one(), red: [10, Y, Y, Y], green: [at('green', 15), at('green', 15), Y, Y], blue: [at('blue', 15), Y, Y, Y] }), 'a0');
  assert.deepEqual([house(t, 'red'), house(t, 'green'), house(t, 'blue')], [[TAKEN, Y, Y, Y], YARD, YARD]);
  assert.equal(t.capture!.victims.length, 3);
});

test('no capture on safe squares', () => {
  for (const sq of [8, 13, 21, 26]) {
    const t = play(st({ dice: [3], rules: one(), red: [sq - 3, Y, Y, Y], green: [at('green', sq), Y, Y, Y] }), 'a0');
    assert.deepEqual([house(t, 'red')[0], house(t, 'green')[0], t.turn, t.capture], [sq, at('green', sq), 1, null]);
  }
});

test('finishing by capture and through the home column are stored apart, and both count towards the win', () => {
  const s = st({ dice: [2], rules: one(), red: [54, TAKEN, TAKEN, HOME] });
  const t = play(s, 'a0');
  assert.deepEqual(house(t, 'red'), [HOME, TAKEN, TAKEN, HOME]);
  assert.deepEqual(naija.outcome(t), { over: true, winners: [0], reason: 'all tokens finished' });
  assert.equal(naija.toAct(t), null);
  // A capture can finish the last token; the other die is not needed.
  const last = play(st({ dice: [2, 3], red: [10, HOME, HOME, TAKEN], green: [at('green', 12), Y, Y, Y] }), 'a0');
  assert.equal(naija.outcome(last).over, true);
  assert.ok(naijaDone(HOME) && naijaDone(TAKEN) && !naijaDone(LAP));
});

test('home needs the exact number', () => {
  assert.deepEqual(legal(st({ dice: [3], rules: one(), red: [54, HOME, HOME, HOME] })), ['p']);
  assert.equal(house(play(st({ dice: [2], rules: one(), red: [54, 3, Y, Y] }), 'a0'), 'red')[0], HOME);
});

// ---------------- houses ----------------

test('2 players hold two opposite houses each, with 8 tokens; 3 and 4 players hold one', () => {
  const s = naija.init({ ruleset: 'naija', players: 2 }, 'x');
  assert.deepEqual([s.colours, s.owners, s.tokens.length], [['red', 'green', 'yellow', 'blue'], [0, 1, 0, 1], 4]);
  assert.deepEqual([housesOf(s, 0), housesOf(s, 1)], [[0, 2], [1, 3]]);
  assert.deepEqual([tokenAt(s, 0, 6), tokenNo(s, 2, 2)], [{ house: 2, token: 2 }, 6]);
  assert.deepEqual([naijaSide(2, 0), naijaSide(2, 1), naijaSide(3, 2), naijaSide(4, 3)], ['Red + Yellow', 'Green + Blue', 'Yellow', 'Blue']);
  const three = naija.init({ ruleset: 'naija', players: 3 }, 'x');
  assert.deepEqual([three.colours, three.owners], [['red', 'green', 'yellow'], [0, 1, 2]]);
  const four = naija.init({ ruleset: 'naija', players: 4 }, 'x');
  assert.deepEqual([four.colours, four.owners], [[...COLOURS], [0, 1, 2, 3]]);
  assert.throws(() => play(st({ players: 4, dice: [6, 6] }), 'a4'), /cannot be played/); // one house: tokens 0-3 only
});

test('2 players: one roll can be split across both houses', () => {
  const s = st({ players: 2, dice: [6, 3], red: [10, Y, Y, Y], yellow: [20, Y, Y, Y] });
  assert.ok(['a0', 'a1', 'a4', 'a5', 'b0', 'b4'].every((a) => legal(s).includes(a)));
  const t = play(s, 'a5', 'b0'); // yellow comes out with the 6, red moves 3
  assert.deepEqual([house(t, 'red'), house(t, 'yellow')], [[13, Y, Y, Y], [20, 0, Y, Y]]);
  assert.equal(t.turn, 1); // then the other player, whatever the house
  assert.deepEqual(legal(play(st({ players: 2, dice: [6, 6], turn: 1 }), 'a0')), ['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7']);
});

test('each token follows its own house: start square, path and home column', () => {
  const s = st({ players: 2, dice: [6, 6], turn: 1 });
  const t = play(s, 'a0', 'b4');
  assert.deepEqual([naijaSquare('green', house(t, 'green')[0]), naijaSquare('blue', house(t, 'blue')[0])], [13, 39]);
  const h = play(st({ players: 2, dice: [4, 2], red: [49, Y, Y, Y], yellow: [50, Y, Y, Y] }), 'a0', 'b4');
  assert.deepEqual([house(h, 'red')[0], house(h, 'yellow')[0]], [53, 52]); // each in its own column
});

test('a player never captures or blocks their own houses', () => {
  const s = st({ players: 2, dice: [2], rules: one({ blockades: true }), red: [10, Y, Y, Y], yellow: [at('yellow', 12), at('yellow', 12), Y, Y] });
  const t = play(s, 'a0');
  assert.deepEqual([house(t, 'red')[0], house(t, 'yellow').slice(0, 2), t.capture, t.turn], [12, [at('yellow', 12), at('yellow', 12)], null, 1]);
  // The same tokens held by different players (4 players) are a blockade.
  assert.deepEqual(legal(st({ dice: [2], rules: one({ blockades: true }), red: [10, HOME, HOME, HOME], yellow: [at('yellow', 12), at('yellow', 12), Y, Y] })), ['p']);
});

test('2 players: the win needs all 8 tokens', () => {
  const s = st({ players: 2, dice: [2], rules: one(), red: [54, HOME, TAKEN, HOME], yellow: [30, TAKEN, TAKEN, TAKEN] });
  const t = play(s, 'a0');
  assert.deepEqual([house(t, 'red'), naija.outcome(t).over], [[HOME, HOME, TAKEN, HOME], false]);
  const u = play(st({ players: 2, dice: [2], rules: one(), red: DONE, yellow: [54, TAKEN, TAKEN, TAKEN] }), 'a4');
  assert.deepEqual(naija.outcome(u).winners, [0]);
});

// ---------------- options ----------------

test('blockades stop landing and passing, for single dice and for the second die', () => {
  const pair = [at('green', 15), at('green', 15), Y, Y];
  const on = one({ blockades: true });
  assert.deepEqual(legal(st({ dice: [5], red: [10, HOME, HOME, HOME], green: pair, rules: on })), ['p']);
  assert.deepEqual(legal(st({ dice: [6], red: [10, HOME, HOME, HOME], green: pair, rules: on })), ['p']);
  assert.deepEqual(legal(st({ dice: [4], red: [10, HOME, HOME, HOME], green: pair, rules: on })), ['a0']);
  const s = play(st({ dice: [4, 3], red: [10, HOME, HOME, HOME], green: pair, rules: { blockades: true } }), 'a0');
  assert.deepEqual([s.dice, s.turn], [null, 1]); // the 3 would pass 15: forfeited
  assert.deepEqual(legal(st({ dice: [6], rules: on, green: [at('green', 0), at('green', 0), Y, Y] })), ['p']); // on your start square
  // Two tokens of one player but different houses are not a blockade.
  const mixed = st({ players: 2, turn: 1, dice: [2], rules: on, green: [at('green', 20) , Y, Y, Y], red: [22, Y, Y, Y], yellow: [at('yellow', 22), Y, Y, Y] });
  assert.equal(house(play(mixed, 'a0'), 'green')[0], TAKEN);
});

test('no home without a kill: tokens go round again; one capture opens both houses', () => {
  const go = (from: number, n: number, kills = [false, false, false, false]) => house(play(st({ dice: [n], kills, red: [from, Y, Y, Y], rules: one({ killToGoHome: true }) }), 'a0'), 'red')[0];
  assert.deepEqual([go(48, 4), go(48, 3), go(LAP, 2)], [0, LAP, 1]);
  assert.deepEqual([naijaSquare('red', LAP), naijaSquare('yellow', LAP)], [51, 25]);
  const yes = [true, false, false, false];
  assert.deepEqual([go(48, 4, yes), go(50, 6, yes), go(LAP, 2, yes)], [52, HOME, 1]);
  assert.equal(house(play(st({ dice: [4], red: [48, Y, Y, Y], rules: one() }), 'a0'), 'red')[0], 52); // option off
  // A red capture with the first die lets yellow go home with the second.
  const s = st({ players: 2, dice: [2, 4], rules: { killToGoHome: true }, red: [10, Y, Y, Y], yellow: [49, Y, Y, Y], green: [at('green', 12), Y, Y, Y] });
  assert.equal(house(play(s, 'a0', 'b4'), 'yellow')[0], 53);
  assert.equal(house(play(s, 'b4', 'a0'), 'yellow')[0], 1);
  assert.deepEqual(play(s, 'a0').kills, [true, false]);
});

test('three sixes: the third in a row ends the turn and is not played, even after a capture', () => {
  const find = (n: 1 | 2) => [...Array(5000).keys()].find((i) => die('seed', i) === 6 && (n === 1 || die('seed', i + 1) === 6))!;
  for (const n of [1, 2] as const) {
    const base = { rolls: find(n), sixes: 2, again: true, red: [10, Y, Y, Y] };
    const s = play(st({ ...base, rules: { dice: n } }), 'r');
    assert.deepEqual([s.turn, s.dice, s.sixes, house(s, 'red')[0], s.lost], [1, null, 0, 10, { seat: 0, dice: Array(n).fill(6) }]);
    assert.equal(play(st({ ...base, rules: { dice: n, threeSixes: false } }), 'r').dice!.length, n);
    assert.equal(play(st({ ...base, sixes: 1, rules: { dice: n } }), 'r').sixes, 2);
  }
  // Second double 6 with a capture: the count carries into the bonus roll.
  const t = play(st({ dice: [6, 6], sixes: 2, red: [10, 20, HOME, HOME], green: [at('green', 16), Y, Y, Y] }), 'a0', 'b1');
  assert.deepEqual([t.turn, t.sixes], [0, 2]);
});

test('must capture: a play that leads to a capture is compulsory, with either die', () => {
  const p = { red: [10, 30, HOME, HOME], green: [at('green', 12), Y, Y, Y] };
  assert.deepEqual(legal(st({ ...p, dice: [2], rules: one() })), ['a0', 'a1']);
  assert.deepEqual(legal(st({ ...p, dice: [2], rules: one({ mustCapture: true }) })), ['a0']);
  const s = st({ ...p, dice: [2, 3], rules: { mustCapture: true } });
  assert.ok(naijaPlans(s).every((x) => x.captures > 0));
  assert.deepEqual(legal(s), ['a0', 'b1']); // capture now, or first move the other token 3
  assert.deepEqual(legal(play(s, 'b1')), ['a0']);
  assert.throws(() => play(s, 'a1'), /cannot be played/);
  assert.deepEqual(legal(st({ ...p, dice: [4], rules: one({ mustCapture: true }) })), ['a0', 'a1']); // nothing to take
});

// ---------------- the ruleset ----------------

test('bad input is refused; options are cleaned; rated play is fixed; the summary names the new rules', () => {
  for (const t of ['x', 'a8', 'a0b0', 'm0', '']) assert.throws(() => naija.decode(t));
  assert.throws(() => play(st({}), 'a0'), /roll first/);
  assert.deepEqual(planActions('a0b5'), ['a0', 'b5']);
  assert.deepEqual(planActions('r'), ['r']);
  assert.equal(engineFor('ludo', { ruleset: 'naija' }), naija);
  assert.equal(engineFor('ludo', { ruleset: 'classic' }), ludo);
  assert.deepEqual([ratingKey('ludo', { ruleset: 'naija' }), ratingKey('ludo', {})], ['ludo:naija', 'ludo']);
  assert.deepEqual(rulesConfig('ludo', { ruleset: 'naija', rules: { dice: 7, blockades: 'yes', mustCapture: true, captureGoesHome: false } }).rules, { ...NAIJA_RATED, mustCapture: true });
  assert.deepEqual(rulesConfig('ludo', { ruleset: 'naija', rules: { dice: 1, mustCapture: true } }, true).rules, NAIJA_RATED);
  const text = rulesOf('ludo', { ruleset: 'naija' }).join(' ');
  assert.ok(text.includes('With 2 players, each player holds two houses') && text.includes('Capture a token and it goes back to base, while yours finishes straight away'));
  assert.ok(!rulesOf('ludo', { ruleset: 'classic' }).join(' ').includes('two houses'));
});

test('fuzz: 2-4 players, 1 and 2 dice, every mix of options: the rules hold at every step, games finish and replay exactly', () => {
  const keys = ['blockades', 'killToGoHome', 'threeSixes', 'mustCapture'] as const;
  let games = 0, captures = 0, doubles = 0;
  for (const dice of [1, 2] as const)
    for (let mix = 0; mix < 16; mix++)
      for (const players of [2, 3, 4] as const)
        for (let g = 0; g < 3; g++) {
          const rules = { dice, ...Object.fromEntries(keys.map((k, i) => [k, !!(mix & (1 << i))])) } as NaijaRules;
          const config = { ruleset: 'naija' as const, players, rules };
          const seed = `fuzz-${dice}-${mix}-${players}-${g}`;
          let s = naija.init(config, seed);
          const actions: string[] = [];
          let inRoll = 0;
          while (naija.toAct(s) !== null) {
            const l = naija.legalActions(s);
            assert.ok(l.length > 0 && new Set(l).size === l.length);
            const a = l[hash32(`${seed}/${actions.length}`) % l.length];
            const b = s;
            s = play(s, a);
            actions.push(a);
            assert.ok(actions.length < 80_000, `${seed} does not end`);
            if (a === 'r') { inRoll = 0; assert.ok(b.dice === null); continue; }
            if (a === 'p') continue;
            const { house: h, token } = tokenAt(b, b.turn, Number(a[1]));
            const hit = s.tokens.some((t, x) => t.some((p, i) => p === Y && b.tokens[x][i] !== Y));
            if (hit) {
              captures++;
              inRoll++;
              if (inRoll === 2) doubles++;
              assert.equal(s.tokens[h][token], TAKEN);
              assert.ok(s.capture!.victims.every((v) => b.owners[v.house] !== b.turn), 'captured an own token');
              if (naija.toAct(s) !== null) assert.equal(s.turn, b.turn, 'a capture keeps the turn: the other die, or a bonus roll');
            } else assert.notEqual(s.tokens[h][token], TAKEN);
            // Nothing else of the mover's changes, and finished tokens never move again.
            b.tokens.forEach((t, x) => t.forEach((p, i) => {
              if (naijaDone(p)) assert.equal(s.tokens[x][i], p);
              if (b.owners[x] === b.turn && (x !== h || i !== token)) assert.equal(s.tokens[x][i], p);
            }));
            if (s.dice) assert.deepEqual([s.dice, s.used.filter(Boolean).length, s.turn], [b.dice, 1, b.turn]);
            if (rules.killToGoHome) s.tokens.forEach((t, x) => assert.ok(s.kills[s.owners[x]] || t.every((p) => p <= 50 || p === LAP)));
          }
          const w = naija.outcome(s).winners;
          assert.equal(w.length, 1);
          assert.equal(housesOf(s, w[0]).flatMap((h) => s.tokens[h]).filter(naijaDone).length, players === 2 ? 8 : 4);
          assert.deepEqual(replay(naija, { game: 'ludo', config, seed, actions }).at(-1), s);
          games++;
        }
  assert.equal(games, 288);
  assert.ok(captures > 1000 && doubles > 0, `${captures} captures, ${doubles} double captures`);
});

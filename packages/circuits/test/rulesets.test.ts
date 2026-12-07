// The published circuits on the regional rulesets: same eight one-bit inputs, legal and sensible play.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draughts, draughtsPosition, engineFor, hash32, ludoNaija, planActions, HOME, LAP, type NaijaState } from '@kavren/engine';
import { PERSONALITIES, candidatesFor, checkersCandidates, decide, leagueRecord, ludoCandidates, replayHash, testMatch, turnOf, playChoice, circuitFor, type Personality } from '../src/index.ts';

const REGIONAL = [['checkers', 'nigerian'], ['checkers', 'international'], ['ludo', 'naija']] as const;
/** Option sets to fuzz: the rated ones, and everything switched the other way. */
const MIXES: Record<string, object[]> = {
  nigerian: [{}, { menCaptureBackward: false, onePieceLoses: true }],
  international: [{}],
  naija: [{}, { dice: 1 }, { blockades: true, killToGoHome: true, threeSixes: false, mustCapture: true }, { dice: 1, blockades: true, killToGoHome: true, mustCapture: true }],
};
const roster = (game: string) => PERSONALITIES.filter((p) => p.game === game);

/** Plays a circuit (null = uniformly random) in each seat; checks every candidate on the way. */
async function game(g: 'checkers' | 'ludo', ruleset: string, seats: (Personality | null)[], seed: string, rules = {}, players = 2, check = true) {
  const config = { ruleset, players, rules };
  const e = engineFor(g, config);
  let s = e.init(config, seed);
  let options = 0;
  for (let ply = 0; e.toAct(s) !== null; ply++) {
    assert.ok(ply < 20_000, 'game does not end');
    const t = turnOf(e, g, s);
    let a: string;
    if ('forced' in t) a = t.forced;
    else {
      const legal = new Set(check ? e.legalActions(s).map((x: any) => e.encode(x)) : []);
      for (const c of check ? t.candidates : []) {
        assert.equal(c.features.length, 8);
        assert.ok(c.features.every((b) => b === 0 || b === 1), 'every input is one bit');
        // Every candidate is a legal move, or a whole Naija turn whose dice are each legal when their turn comes.
        if (ruleset === 'naija') playChoice(e, s, c.action);
        else assert.ok(legal.has(c.action), `${c.action} is not legal`);
      }
      options = Math.max(options, t.candidates.length);
      const p = seats[e.toAct(s)!];
      a = p ? (await decide(p, t.candidates, seed, ply)).action : t.candidates[hash32(`${seed}:${ply}:rnd`) % t.candidates.length].action;
    }
    s = playChoice(e, s, a);
  }
  return { winners: e.outcome(s).winners, options };
}

test('every published circuit plays legal games on the regional rulesets, within its score range', async () => {
  for (const [g, ruleset] of REGIONAL)
    for (const p of roster(g)) {
      const { c } = circuitFor(p);
      for (const rules of MIXES[ruleset])
        for (let i = 0; i < 4; i++) {
          const players = g === 'ludo' ? 2 + (i % 3) : 2;
          await game(g, ruleset, Array.from({ length: players }, (_, k) => (k ? roster(g)[(i + k) % 3] : p)), `legal-${i}`, rules, players);
        }
      const s = engineFor(g, { ruleset }).init({ ruleset, players: 2 }, 'x');
      const cands = g === 'ludo' ? candidatesFor('ludo', { ...s, dice: [6, 6] }) : candidatesFor('checkers', s);
      const d = await decide(p, cands, 'x', 0);
      assert.ok(d.scores.every((x) => x >= 0 && x <= c.maxScore));
    }
});

test('every published circuit beats random play on the regional rulesets', async (t) => {
  for (const [g, ruleset] of REGIONAL)
    for (const p of roster(g)) {
      let w = 0, l = 0, n = 0;
      const games = 40;
      for (let i = 0; i < games; i++) {
        const seat = i % 2;
        const r = await game(g, ruleset, seat === 0 ? [p, null] : [null, p], `vs-random-${i}`, {}, 2, false);
        n++;
        if (r.winners.includes(seat)) w++;
        else if (r.winners.length) l++;
      }
      t.diagnostic(`${g}:${ruleset} ${p.name} #${p.onchain?.id}: ${w} won, ${l} lost, ${n - w - l} drawn of ${n} against random`);
      assert.ok(w > l, `${p.key} loses to random play`);
    }
});

test('draughts features on 10x10', () => {
  const f = (s: any, a: string) => checkersCandidates(s).find((c) => c.action === a)!.features;
  assert.deepEqual(f(draughts.init({}, ''), '35-30'), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(f(draughtsPosition({ white: [7, 48], black: [45] }), '7-1'), [0, 0, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(f(draughtsPosition({ white: [46, 20], black: [1] }), '46-41').slice(3, 5), [0, 1]);
  assert.deepEqual(f(draughtsPosition({ white: [28], black: [22, 23, 13] }), '28x19x8').slice(0, 2), [1, 1]);
  assert.equal(f(draughtsPosition({ white: [33], black: [1] }), '33-28')[5], 1);
  assert.equal(f(draughtsPosition({ white: [40], black: [1] }), '40-35')[7], 1);
});

test('Naija Ludo candidates are whole turns over all of the player\'s tokens', () => {
  const st = (players: 2 | 4, dice: number[], tokens: number[][]): NaijaState => ({ ...ludoNaija.init({ ruleset: 'naija', players }, 's'), dice, used: dice.map(() => false), tokens });
  const Y = [-1, -1, -1, -1];
  // Two houses, all in the yard, double 6: turns reach all 8 tokens.
  const out = ludoCandidates(st(2, [6, 6], [Y, Y, Y, Y]));
  const used = new Set(out.flatMap((c) => planActions(c.action).map((a) => Number(a[1]))));
  assert.deepEqual([...used].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(out.some((c) => c.label === '6 → red 1, 6 → yellow 1'));
  // With one house each the labels stay short, and only 4 tokens are used.
  assert.equal(ludoCandidates(st(4, [6, 4], [Y, Y, Y, Y]))[0].label, '6 → token 1, 4 → token 1');
  // 3 then 5, or 5 then 3, on one token reach the same square: one candidate.
  assert.equal(ludoCandidates(st(4, [3, 5], [[10, HOME, HOME, HOME], Y, Y, Y])).length, 1);
  // A capture (green stands on square 12) sets both the capture and the finish bit, still as single bits.
  const hit = ludoCandidates(st(4, [2, 3], [[10, 30, HOME, HOME], [LAP, -1, -1, -1], Y, Y]));
  const take = hit.find((c) => c.features[1] === 1)!;
  assert.equal(take.features[3], 1);
  assert.ok(hit.some((c) => c.features[1] === 0 && c.features[3] === 0));
});

test('a circuit plays a full 2-player Naija game against a person\'s seat, 8 tokens each, from legal moves only', async () => {
  for (const p of roster('ludo')) {
    const config = { ruleset: 'naija', players: 2 };
    let s = ludoNaija.init(config as any, 'person');
    const houses = new Set<number>();
    for (let n = 0; ludoNaija.toAct(s) !== null; n++) {
      assert.ok(n < 5000);
      const t = turnOf(ludoNaija, 'ludo', s);
      const seat = s.turn;
      const choice = 'forced' in t ? t.forced : seat === 1 ? (await decide(p, t.candidates, 'person', n)).action : t.candidates[hash32(`p${n}`) % t.candidates.length].action;
      s = playChoice(ludoNaija, s, choice, (a) => { if (seat === 1 && /^[ab]/.test(a)) houses.add(a[1] < '4' ? 0 : 1); });
    }
    assert.equal(houses.size, 2, 'the circuit uses both of its houses');
    assert.equal(ludoNaija.outcome(s).winners.length, 1);
  }
});

test('default records keep their hash; regional records name their ruleset', () => {
  const g = { game: 'checkers' as const, seed: '0x1', circuits: [3, 4] as [number, number], actions: ['c3-d4'] };
  const old = '{"game":"checkers","seed":"0x1","circuits":[3,4],"actions":["c3-d4"]}';
  assert.equal(leagueRecord(g), old);
  assert.equal(leagueRecord({ ...g, ruleset: 'english' }), old);
  assert.equal(leagueRecord({ ...g, ruleset: 'international' }), '{"game":"checkers","ruleset":"international","seed":"0x1","circuits":[3,4],"actions":["c3-d4"]}');
  assert.notEqual(replayHash(g), replayHash({ ...g, ruleset: 'international' }));
});

test('Studio test matches run on either ruleset and are repeatable', async () => {
  for (const [g, ruleset] of REGIONAL) {
    const [a, b] = roster(g);
    const r = await testMatch(g, a, b, 4, 's', undefined, ruleset);
    assert.equal(r.wins + r.losses + r.draws, 4);
    assert.deepEqual(await testMatch(g, a, b, 4, 's', undefined, ruleset), r);
    assert.notDeepEqual(await testMatch(g, a, b, 4, 's'), r);
  }
});

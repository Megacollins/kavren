// The published circuits on the regional rulesets: same eight one-bit inputs, legal and sensible play.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draughts, draughtsPosition, engineFor, hash32, ludoNaija, HOME, type NaijaState } from '@kavren/engine';
import { PERSONALITIES, candidatesFor, checkersCandidates, decide, leagueRecord, ludoCandidates, replayHash, testMatch, turnOf, circuitFor, type Personality } from '../src/index.ts';

const REGIONAL = [['checkers', 'nigerian'], ['checkers', 'international'], ['ludo', 'naija']] as const;
/** Option sets to fuzz: the rated ones, and everything switched the other way. */
const MIXES: Record<string, object[]> = {
  nigerian: [{}, { menCaptureBackward: false, onePieceLoses: true }],
  international: [{}],
  naija: [{}, { dice: 1 }, { blockades: true, killToGoHome: true, threeSixes: false, mustCapture: true, captureGoesHome: true }, { dice: 1, blockades: true, killToGoHome: true, mustCapture: true }],
};
const roster = (game: string) => PERSONALITIES.filter((p) => p.game === game);

/** Plays a circuit (null = uniformly random) in each seat; checks every candidate on the way. */
async function game(g: 'checkers' | 'ludo', ruleset: string, seats: (Personality | null)[], seed: string, rules = {}, players = 2) {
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
      const legal = new Set(e.legalActions(s).map((x: any) => e.encode(x)));
      for (const c of t.candidates) {
        assert.equal(c.features.length, 8);
        assert.ok(c.features.every((b) => b === 0 || b === 1), 'every input is one bit');
        assert.ok(legal.has(c.action), `${c.action} is not legal`);
      }
      options = Math.max(options, t.candidates.length);
      const p = seats[e.toAct(s)!];
      a = p ? (await decide(p, t.candidates, seed, ply)).action : t.candidates[hash32(`${seed}:${ply}:rnd`) % t.candidates.length].action;
    }
    s = e.apply(s, e.decode(a));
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
      const games = g === 'ludo' ? 120 : 40;
      for (let i = 0; i < games; i++) {
        const seat = i % 2;
        const r = await game(g, ruleset, seat === 0 ? [p, null] : [null, p], `vs-random-${i}`);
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

test('Naija Ludo candidates are whole turns, one per resulting position', () => {
  const st = (x: Partial<NaijaState>): NaijaState => ({ ...ludoNaija.init({ ruleset: 'naija', players: 2 }, 's'), ...x });
  // All in the yard, 6 and 4: four identical-looking plans differ only in which token leaves.
  const out = ludoCandidates(st({ dice: [6, 4] }));
  assert.equal(out.length, 4);
  assert.equal(out[0].label, '6 → token 1, 4 → token 1');
  assert.equal(out[0].features[0], 1);
  // 3 then 5, or 5 then 3, on one token reach the same square: one candidate.
  const c = ludoCandidates(st({ dice: [3, 5], tokens: [[10, HOME, HOME, HOME], [-1, -1, -1, -1]] }));
  assert.equal(c.length, 1);
  // ...unless the order changes who is captured (yellow stands on square 12).
  const hit = ludoCandidates(st({ dice: [2, 5], tokens: [[10, HOME, HOME, HOME], [38, -1, -1, -1]] }));
  assert.deepEqual(hit.map((x) => x.features[1]).sort(), [0, 1]);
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

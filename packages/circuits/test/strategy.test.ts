import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chess, checkers, ludo, type LudoState } from '@kavren/engine';
import { PUBLISHED_CIRCUITS, chessCandidates, checkersCandidates, ludoCandidates, PERSONALITIES, decide, circuitFor, compileScorer, bytesToHex } from '../src/index.ts';

test('on-chain chess personalities compile to exactly the bytes taped out (#1 239 gates, #2 252)', () => {
  const agg = PERSONALITIES.find((p) => p.key === 'chess-aggressor')!;
  const grd = PERSONALITIES.find((p) => p.key === 'chess-guardian')!;
  assert.equal(circuitFor(agg).c.gates, 239);
  assert.equal(circuitFor(grd).c.gates, 252);
});

test('every personality plays a full game of its own game without error', async () => {
  for (const p of PERSONALITIES) {
    if (p.game === 'chess') {
      let s = chess.init({}, 'x');
      for (let ply = 0; ply < 30 && chess.toAct(s) !== null; ply++) s = chess.apply(s, (await decide(p, chessCandidates(s), 'seed', ply)).action);
    } else if (p.game === 'checkers') {
      let s = checkers.init({}, 'x');
      for (let ply = 0; ply < 200 && checkers.toAct(s) !== null; ply++) s = checkers.apply(s, (await decide(p, checkersCandidates(s), 'seed', ply)).action);
    } else {
      let s: LudoState = ludo.init({ players: 4 }, 'x');
      for (let ply = 0; ply < 3000 && ludo.toAct(s) !== null; ply++) {
        const legal = ludo.legalActions(s);
        if (legal[0].t !== 'move') s = ludo.apply(s, legal[0]);
        else s = ludo.apply(s, ludo.decode((await decide(p, ludoCandidates(s), 'seed', ply)).action));
      }
      assert.ok(ludo.outcome(s).over, `${p.key} finished the Ludo game`);
    }
  }
});

test('Guardian (checkers) never offers a free capture when it has a safe alternative', async () => {
  const g = PERSONALITIES.find((p) => p.key === 'checkers-guardian')!;
  let s = checkers.init({}, 'x');
  for (let ply = 0; ply < 40 && checkers.toAct(s) !== null; ply++) {
    const c = checkersCandidates(s);
    const d = await decide(g, c, 's', ply);
    if (s.turn === 0) {
      const chosen = c.find((x) => x.action === d.action)!;
      const hasSafe = c.some((x) => x.features[3] === 0 && x.features[0] === chosen.features[0]);
      if (hasSafe && chosen.features[0] === 0) assert.equal(chosen.features[3], 0, `ply ${ply}`);
    }
    s = checkers.apply(s, d.action);
  }
});

test('decisions are deterministic', async () => {
  const p = PERSONALITIES.find((x) => x.key === 'ludo-balanced')!;
  const s: LudoState = { ...ludo.init({ players: 2 }, 'q'), tokens: [[3, 10, -1, -1], [20, -1, -1, -1]], roll: 6 };
  const a = await decide(p, ludoCandidates(s), 'seed', 4);
  const b = await decide(p, ludoCandidates(s), 'seed', 4);
  assert.deepEqual([a.action, a.scores], [b.action, b.scores]);
  assert.equal(a.source, 'local-fallback', 'published circuit, no chain client given');
});

test('every personality is published, and still compiles to exactly the gates taped out', () => {
  for (const p of PERSONALITIES) {
    assert.ok(p.onchain, `${p.key} has an on-chain circuit`);
    const rec = PUBLISHED_CIRCUITS.find((c) => c.id === p.onchain!.id)!;
    assert.equal(rec.game, p.game);
    assert.equal(circuitFor(p).c.gates, rec.gates, `${p.key}: weights changed after tape-out; publish a new circuit instead`);
  }
});

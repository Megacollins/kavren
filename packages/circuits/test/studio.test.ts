import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePersonality, templatesFor, testMatch, stats, FEATURE_GUIDE, LAYOUT, STUDIO_GAMES } from '../src/index.ts';

test('every game has 8 explained features matching its layout', () => {
  for (const g of STUDIO_GAMES) {
    assert.equal(FEATURE_GUIDE[g].length, 8);
    assert.equal(LAYOUT[g].length, 8);
    assert.ok(templatesFor(g).length >= 2);
  }
});

test('custom personalities validate weights and compile', () => {
  assert.throws(() => makePersonality('chess', 'x', [1, 2, 3]));
  assert.throws(() => makePersonality('chess', 'x', [16, 0, 0, 0, 0, 0, 0, 0]));
  const p = makePersonality('checkers', 'Mine', [9, 9, 3, -15, -2, 1, 0, 2]);
  const s = stats(p);
  assert.ok(s.gates > 50 && s.gates < 400, `gates ${s.gates}`);
});

test('test matches are deterministic and count every game', async () => {
  const mine = makePersonality('checkers', 'Mine', [9, 9, 3, -15, -2, 1, 0, 2]);
  const other = templatesFor('checkers')[0];
  const a = await testMatch('checkers', mine, other, 4, 'seed');
  const b = await testMatch('checkers', mine, other, 4, 'seed');
  assert.deepEqual(a, b);
  assert.equal(a.wins + a.losses + a.draws, 4);
  const ludo = await testMatch('ludo', makePersonality('ludo', 'L', [5, 12, 4, 7, 4, -6, 6, 1]), templatesFor('ludo')[2], 2, 's');
  assert.equal(ludo.wins + ludo.losses + ludo.draws, 2);
});

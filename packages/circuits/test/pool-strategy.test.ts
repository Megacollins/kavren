import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pool, type PoolState } from '@kavren/engine';
import { PERSONALITIES, poolCandidates, withAimError, decide } from '../src/index.ts';

test('pool personalities play complete games against each other', async () => {
  const roster = PERSONALITIES.filter((p) => p.game === 'pool');
  let finished = 0, shots = 0, pots = 0;
  for (let g = 0; g < 3; g++) {
    const a = roster[g % 3], b = roster[(g + 1) % 3];
    let s: PoolState = pool.init({}, `g${g}`);
    for (let n = 0; n < 160 && !s.result; n++) {
      const p = s.turn === 0 ? a : b;
      const c = poolCandidates(s);
      assert.ok(c.length > 0, 'always has a candidate');
      const d = await decide(p, c, `g${g}`, n);
      s = pool.apply(s, withAimError(d.action, `g${g}`, n));
      shots++;
      pots += s.last!.pocketed.filter((x) => x !== 0).length;
    }
    if (s.result) finished++;
  }
  console.log(`finished ${finished}/3 games, ${shots} shots, ${pots} balls potted`);
  assert.ok(finished >= 2, `finished ${finished}/3`);
});

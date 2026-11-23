import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileScorer, referenceScore } from '../src/compiler.ts';
import { load, beat } from '../src/netlist.ts';
import { PERSONALITIES } from '../src/chess.ts';

const toInt = (bits: number[]) => bits.reduce((s, b, i) => s + (b << i), 0);

for (const [name, sc] of Object.entries(PERSONALITIES)) {
  test(`${name}: circuit matches the weighted sum on all 256 inputs`, () => {
    const c = compileScorer(sc);
    const circuit = load(c.netlist, c.nIn, c.nOut); // also checks TAP-02 well-formedness
    assert.equal(circuit.nState, 0);
    for (let x = 0; x < 1 << c.nIn; x++) {
      const bits = Array.from({ length: c.nIn }, (_, i) => (x >> i) & 1);
      assert.equal(toInt(beat(circuit, [], bits)[1]), referenceScore(sc, bits), `input ${x}`);
    }
    console.log(`${name}: ${c.gates} NAND, nIn ${c.nIn}, nOut ${c.nOut}, ${c.netlist.length} bytes`);
  });
}

test('personalities compile to different netlists', () => {
  const [a, b] = Object.values(PERSONALITIES).map((s) => Buffer.from(compileScorer(s).netlist).toString('hex'));
  assert.notEqual(a, b);
});

test('random weight sets are exact', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 31) - 15;
  for (let k = 0; k < 40; k++) {
    const sc = { features: Array(8).fill('f'), weights: Array.from({ length: 8 }, rnd) };
    const c = compileScorer(sc);
    const circuit = load(c.netlist, c.nIn, c.nOut);
    for (let x = 0; x < 256; x++) {
      const bits = Array.from({ length: 8 }, (_, i) => (x >> i) & 1);
      assert.equal(toInt(beat(circuit, [], bits)[1]), referenceScore(sc, bits));
    }
  }
});

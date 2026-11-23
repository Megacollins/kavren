// Runs the TAP-02 conformance vectors (assets/tap-02/vectors.json) against src/netlist.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, beat, pack, unpack, hexToBytes, bytesToHex, decode, encode, evalPacked, type Circuit } from '../src/netlist.ts';

const V = JSON.parse(readFileSync(new URL('./tap02-vectors.json', import.meta.url), 'utf8'));
const h = (s: string) => hexToBytes(s.startsWith('0x') ? s : '0x' + s);

function resolverFor(refs: any[]) {
  const map = new Map<string, Circuit>();
  for (const r of refs) map.set(`${r.cpu.toLowerCase()}:${BigInt(r.id)}`, load(h(r.netlist), r.nIn, r.nOut));
  return (cpu: string, cid: bigint) => map.get(`${cpu.toLowerCase()}:${cid}`);
}

for (const v of V.valid) {
  test(`valid: ${v.name}`, () => {
    const c = load(h(v.netlist), v.nIn, v.nOut, resolverFor(v.refs));
    assert.equal(c.nState, v.nState);
    assert.equal(bytesToHex(encode(decode(h(v.netlist), v.nIn))), v.netlist.toLowerCase());
    if (v.truthTable) {
      for (const row of v.truthTable) assert.equal(bytesToHex(evalPacked(c, h(row.inputs))), '0x' + row.outputs, `inputs ${row.inputs}`);
    }
    if (v.beats) {
      for (const b of v.beats) {
        const [ns, out] = beat(c, unpack(h(b.state), c.nState), unpack(h(b.inputs), c.nIn));
        assert.equal(bytesToHex(pack(ns)), '0x' + b.newState);
        assert.equal(bytesToHex(pack(out)), '0x' + b.outputs);
      }
    }
  });
}

for (const v of V.illFormed) {
  test(`ill-formed: ${v.name}`, () => {
    assert.throws(() => load(h(v.netlist), v.nIn, v.nOut, resolverFor(v.refs)), (err: Error) => err.message === v.reason);
  });
}

test('packing edge cases', () => {
  const nand = V.valid.find((x: any) => x.name === V.packingEdgeCases.circuit);
  const c = load(h(nand.netlist), nand.nIn, nand.nOut);
  for (const k of V.packingEdgeCases.cases) assert.equal(bytesToHex(evalPacked(c, h(k.inputs))), '0x' + k.outputs, k.case);
});

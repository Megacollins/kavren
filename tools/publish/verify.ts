// Read-only check of every published Kavren circuit on X Layer mainnet:
// tx succeeded, owner, netlist == compiler output, circuitInfo, and eval() == weighted sum on all 256 inputs.
//   node tools/publish/verify.ts
import { readFileSync } from 'node:fs';
import type { Hex } from 'viem';
import { client, circuitsAbi, evalMany, compileScorer, referenceScore, bytesToHex, hexToBytes, pack, PERSONALITIES, KAVREN_PROCESSOR } from '@kavren/circuits';

const pc = client();
const rec = JSON.parse(readFileSync(new URL('../../poc/out/publish-2-mainnet.json', import.meta.url), 'utf8'));
const C = KAVREN_PROCESSOR.circuits;
let fails = 0;
const check = (n: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) fails++; };

const mint = await pc.getTransactionReceipt({ hash: rec.mintTx });
check(`mint tx ${rec.mintTx.slice(0, 10)}… succeeded (block ${mint.blockNumber})`, mint.status === 'success');

const inputs = Array.from({ length: 256 }, (_, x) => Array.from({ length: 8 }, (_, i) => (x >> i) & 1));
for (const row of rec.circuits) {
  const p = PERSONALITIES.find((q) => q.key === row.key)!;
  const id = BigInt(row.id);
  const r = await pc.getTransactionReceipt({ hash: row.tx });
  const [owner, nl, info] = await Promise.all([
    pc.readContract({ address: C, abi: circuitsAbi, functionName: 'ownerOf', args: [id] }),
    pc.readContract({ address: C, abi: circuitsAbi, functionName: 'netlist', args: [id] }),
    pc.readContract({ address: C, abi: circuitsAbi, functionName: 'circuitInfo', args: [id] }),
  ]);
  const c = compileScorer(p.scorer);
  const outs = await evalMany(pc, C, id, inputs.map((b) => bytesToHex(pack(b))) as Hex[]);
  const bad = inputs.filter((b, x) => hexToBytes(outs[x]).reduce((s, v, i) => s + v * 256 ** i, 0) !== referenceScore(p.scorer, b)).length;
  check(
    `#${id} ${row.game}/${row.name}: tx ok, owner ${owner.slice(0, 8)}…, netlist ${nl.toLowerCase() === bytesToHex(c.netlist) ? 'matches' : 'DIFFERS'}, ${info[3]} gates, eval 256/256 ${bad ? `(${bad} wrong)` : 'exact'}`,
    r.status === 'success' && owner.toLowerCase() === rec.owner && nl.toLowerCase() === bytesToHex(c.netlist) && info[3] === c.gates && info[2] === 0 && bad === 0,
  );
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

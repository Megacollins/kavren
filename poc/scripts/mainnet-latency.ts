// Read-only latency check against the public X Layer RPC (no transactions).
// Our circuits are not on mainnet yet, so this times one Multicall3 of 30 eval() calls on an existing
// mainnet circuit of similar size class: Cerebr #16 (590 NAND, 18 inputs; MIT project, public circuit).
//   node scripts/mainnet-latency.ts

import type { Hex } from 'viem';
import { client, evalMany, circuitsAbi } from '../src/tapeout.ts';

const pc = client();
const CEREBR = '0xB04EB79D1A5EECaabAAfF7B77d7c27578EE693FF' as const;
const ID = 16n;
const info = await pc.readContract({ address: CEREBR, abi: circuitsAbi, functionName: 'circuitInfo', args: [ID] });
const inputs: Hex[] = Array.from({ length: 30 }, (_, i) => `0x${(i * 2654435761 >>> 0).toString(16).padStart(8, '0').slice(0, 6)}` as Hex);
const runs: number[] = [];
for (let k = 0; k < 10; k++) {
  const t0 = performance.now();
  await evalMany(pc, CEREBR, ID, inputs);
  runs.push(Math.round(performance.now() - t0));
}
runs.sort((a, b) => a - b);
console.log(JSON.stringify({ circuit: `${CEREBR} #${ID}`, gates: info[3], evalsPerCall: inputs.length, ms: { min: runs[0], median: runs[5], max: runs[9] }, runs }));

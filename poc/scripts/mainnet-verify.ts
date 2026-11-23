// Read-only verification of the published Kavren processor on X Layer mainnet (no transactions).
//   node scripts/mainnet-verify.ts
// 1. netlist(id) equals the compiler's bytes; 2. eval() equals the weighted sum on all 256 inputs;
// 3. plays PLIES plies with every move chosen by the mainnet circuits, then re-verifies by replay.

import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import type { Address, Hex } from 'viem';
import { client, evalMany, circuitsAbi } from '../src/tapeout.ts';
import { compileScorer, referenceScore } from '../src/compiler.ts';
import { PERSONALITIES } from '../src/chess.ts';
import { bytesToHex, hexToBytes, pack } from '../src/netlist.ts';
import { CircuitOpponent, type Decision } from '../src/opponent.ts';

const pc = client();
const rec = JSON.parse(readFileSync(new URL('../out/mainnet.json', import.meta.url), 'utf8'));
const circuits = rec.processor.circuits as Address;
const toInt = (h: Hex) => hexToBytes(h).reduce((s, b, i) => s + b * 256 ** i, 0);
let fails = 0;
const check = (n: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) fails++; };

for (const c of rec.circuits) {
  const sc = PERSONALITIES[c.name];
  const id = BigInt(c.id);
  const nl = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'netlist', args: [id] });
  check(`${c.name} #${id}: on-chain netlist == compiler output`, nl.toLowerCase() === bytesToHex(compileScorer(sc).netlist));
  const inputs = Array.from({ length: 256 }, (_, x) => Array.from({ length: 8 }, (_, i) => (x >> i) & 1));
  const outs = await evalMany(pc, circuits, id, inputs.map((b) => bytesToHex(pack(b))));
  const bad = inputs.filter((b, x) => toInt(outs[x]) !== referenceScore(sc, b)).length;
  check(`${c.name} #${id}: mainnet eval() == weighted sum on 256/256 inputs`, bad === 0);
}

const byName = Object.fromEntries(rec.circuits.map((c: any) => [c.name, BigInt(c.id)]));
const white = await new CircuitOpponent(pc, { name: 'Aggressor', circuits, id: byName.Aggressor }, 8000).init();
const black = await new CircuitOpponent(pc, { name: 'Guardian', circuits, id: byName.Guardian }, 8000).init();
const game = new Chess();
const log: Decision[] = [];
for (let ply = 0; ply < Number(process.env.PLIES ?? 20) && !game.isGameOver(); ply++) {
  const d = await (game.turn() === 'w' ? white : black).decide(game, 'kavren-mainnet-game-1', ply);
  game.move(d.chosen);
  log.push(d);
}
const ms = log.map((d) => d.chainMs ?? NaN).sort((a, b) => a - b);
check(`${log.length} plies, every move chosen by mainnet eval()`, log.every((d) => d.source === 'chain'));
check('local evaluator agreed with chain on every move', log.every((d) => d.localMatchesChain === true));
const summary = { processor: circuits, pgn: game.pgn().split('\n').pop(), evalMs: { min: ms[0], median: ms[ms.length >> 1], max: ms.at(-1) } };
console.log(JSON.stringify(summary));
writeFileSync(new URL('../out/mainnet-game.json', import.meta.url), JSON.stringify({ summary, decisions: log }, null, 2));
process.exit(fails ? 1 : 0);

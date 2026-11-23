// Plays 20 plies of chess on the anvil fork: Aggressor (white) vs Guardian (black).
// Every move of both sides is chosen by its taped-out circuit through eval() on chain.
// Then the whole game is replayed from the decision log and re-verified with fresh eval() calls.
//   FORK_RPC=http://127.0.0.1:8561 node scripts/fork-game.ts      (after scripts/fork-poc.ts)

import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import type { Address } from 'viem';
import { client, evalMany } from '../src/tapeout.ts';
import { CircuitOpponent, type Decision } from '../src/opponent.ts';
import { hexToBytes } from '../src/netlist.ts';

const RPC = process.env.FORK_RPC ?? 'http://127.0.0.1:8561';
const PLIES = Number(process.env.PLIES ?? 20);
const pc = client(RPC);
const poc = JSON.parse(readFileSync('out/fork-poc.json', 'utf8'));
const circuits = poc.processor.circuits as Address;
const byName = Object.fromEntries(poc.circuits.map((c: any) => [c.name, BigInt(c.id)]));

const white = await new CircuitOpponent(pc, { name: 'Aggressor', circuits, id: byName.Aggressor }).init();
const black = await new CircuitOpponent(pc, { name: 'Guardian', circuits, id: byName.Guardian }).init();

const seed = 'kavren-poc-game-1';
const game = new Chess();
const log: Decision[] = [];
for (let ply = 0; ply < PLIES && !game.isGameOver(); ply++) {
  const side = game.turn() === 'w' ? white : black;
  const d = await side.decide(game, seed, ply);
  game.move(d.chosen);
  log.push(d);
  const top = d.candidates.find((c) => c.lan === d.chosen)!;
  console.log(
    `${String(ply + 1).padStart(2)}. ${d.circuit.name.padEnd(9)} ${top.san.padEnd(7)} score ${String(top.score).padStart(2)}  ` +
      `${d.candidates.length} candidates, ${d.tied} tied, ${d.source} ${d.chainMs ?? '-'} ms, local==chain ${d.localMatchesChain}`,
  );
}

// Replay: from the log alone (FEN + inputs), recompute every score with eval() and the same tie-break.
let replayOk = true;
for (const d of log) {
  const outs = await evalMany(pc, d.circuit.circuits as Address, BigInt(d.circuit.id), d.candidates.map((c) => c.input));
  const scores = outs.map((o) => hexToBytes(o).reduce((s, b, i) => s + b * 256 ** i, 0));
  if (scores.some((s, i) => s !== d.candidates[i].score)) replayOk = false;
}

const chainMs = log.map((d) => d.chainMs!).filter((x) => x !== null);
const summary = {
  plies: log.length,
  pgn: game.pgn(),
  finalFen: game.fen(),
  allFromChain: log.every((d) => d.source === 'chain'),
  allLocalMatchChain: log.every((d) => d.localMatchesChain === true),
  replayVerified: replayOk,
  evalLatencyMs: { min: Math.min(...chainMs), median: chainMs.sort((a, b) => a - b)[chainMs.length >> 1], max: Math.max(...chainMs) },
};
writeFileSync('out/fork-game.json', JSON.stringify({ summary, decisions: log }, null, 2));
console.log('\n' + JSON.stringify(summary, null, 2));
process.exit(summary.allFromChain && summary.allLocalMatchChain && replayOk ? 0 : 1);

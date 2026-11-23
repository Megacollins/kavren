// A circuit opponent: the rules engine lists legal candidates and their feature bits; the taped-out
// circuit scores every candidate via eval() on X Layer (one Multicall3 round trip per move).
// If the chain call fails or times out, the same netlist bytes (read from chain earlier) are evaluated
// locally with the TAP-02 evaluator and the decision is labelled source: 'local-fallback'.

import type { Address, Hex, PublicClient } from 'viem';
import { Chess } from 'chess.js';
import { candidates, features, pickIndex } from './chess.ts';
import { load, evalPacked, pack, bytesToHex, hexToBytes, type Circuit } from './netlist.ts';
import { circuitsAbi, evalMany } from './tapeout.ts';

export interface CircuitRef {
  name: string;
  circuits: Address;
  id: bigint;
}

export interface Decision {
  ply: number;
  fen: string;
  circuit: { name: string; circuits: Address; id: string };
  candidates: { lan: string; san: string; features: number[]; input: Hex; score: number }[];
  chosen: string;
  tied: number;
  source: 'chain' | 'local-fallback';
  chainMs: number | null;
  localMatchesChain: boolean | null;
}

const toInt = (out: Uint8Array) => out.reduce((s, b, i) => s + b * 256 ** i, 0);

export class CircuitOpponent {
  ref: CircuitRef;
  pc: PublicClient;
  local!: Circuit;
  timeoutMs: number;
  constructor(pc: PublicClient, ref: CircuitRef, timeoutMs = 4000) {
    this.pc = pc;
    this.ref = ref;
    this.timeoutMs = timeoutMs;
  }

  /** Read the netlist from chain once; the local evaluator only ever runs these on-chain bytes. */
  async init() {
    const [nl, info] = await Promise.all([
      this.pc.readContract({ address: this.ref.circuits, abi: circuitsAbi, functionName: 'netlist', args: [this.ref.id] }),
      this.pc.readContract({ address: this.ref.circuits, abi: circuitsAbi, functionName: 'circuitInfo', args: [this.ref.id] }),
    ]);
    this.local = load(hexToBytes(nl), info[0], info[1]);
    return this;
  }

  async decide(game: Chess, seed: string, ply: number): Promise<Decision> {
    const moves = candidates(game);
    const feats = moves.map((m) => features(game, m));
    const inputs = feats.map((f) => bytesToHex(pack(f)));
    const localScores = inputs.map((x) => toInt(evalPacked(this.local, hexToBytes(x))));

    let scores = localScores;
    let source: Decision['source'] = 'local-fallback';
    let chainMs: number | null = null;
    let localMatchesChain: boolean | null = null;
    try {
      const t0 = performance.now();
      const outs = await Promise.race([
        evalMany(this.pc, this.ref.circuits, this.ref.id, inputs),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('eval timeout')), this.timeoutMs)),
      ]);
      chainMs = Math.round(performance.now() - t0);
      scores = outs.map((o) => toInt(hexToBytes(o)));
      source = 'chain';
      localMatchesChain = scores.every((s, i) => s === localScores[i]);
    } catch {
      // keep local scores; labelled as fallback
    }
    const { best, tied } = pickIndex(scores, seed, ply);
    return {
      ply,
      fen: game.fen(),
      circuit: { name: this.ref.name, circuits: this.ref.circuits, id: this.ref.id.toString() },
      candidates: moves.map((m, i) => ({ lan: m.lan, san: m.san, features: feats[i], input: inputs[i], score: scores[i] })),
      chosen: moves[best].lan,
      tied: tied.length,
      source,
      chainMs,
      localMatchesChain,
    };
  }
}

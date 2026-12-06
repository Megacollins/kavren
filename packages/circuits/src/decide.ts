// One decision of a circuit opponent: score every candidate with the circuit, pick the best.
// On-chain personalities are scored by eval() on X Layer (one Multicall3 round trip); the same
// netlist is also evaluated locally and both must agree. If the chain is unreachable the local
// result is used and the decision says so. Unpublished personalities are scored locally and say so.

import type { PublicClient } from 'viem';
import { compileScorer, type Compiled } from './compiler.ts';
import { load, evalPacked, pack, bytesToHex, hexToBytes, type Circuit } from './netlist.ts';
import { evalMany } from './tapeout.ts';
import type { Candidate, Personality } from './strategy.ts';

export interface Decision {
  action: string;
  label: string;
  scores: number[];
  candidates: Candidate[];
  tied: number;
  source: 'x-layer' | 'local-fallback' | 'local-unpublished';
  ms: number;
  agreed: boolean | null; // local == chain, when the chain answered
  error?: string; // why the chain was not used, when it was asked
}

const compiled = new Map<string, { c: Compiled; circuit: Circuit }>();
export function circuitFor(p: Personality) {
  let hit = compiled.get(p.key);
  if (!hit) {
    const c = compileScorer(p.scorer);
    hit = { c, circuit: load(c.netlist, c.nIn, c.nOut) };
    compiled.set(p.key, hit);
  }
  return hit;
}

const toInt = (b: Uint8Array) => b.reduce((s, x, i) => s + x * 256 ** i, 0);

/** FNV-based deterministic tie-break, identical in browser and server (no crypto import needed). */
function tieIndex(seed: string, ply: number, n: number) {
  let h = 0x811c9dc5;
  const t = `${seed}:${ply}`;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return h % n;
}

export async function decide(
  p: Personality,
  candidates: Candidate[],
  seed: string,
  ply: number,
  pc?: PublicClient,
  timeoutMs = 6000,
): Promise<Decision> {
  if (!candidates.length) throw new Error('no candidates');
  const { circuit } = circuitFor(p);
  const inputs = candidates.map((c) => pack(c.features));
  const local = inputs.map((x) => toInt(evalPacked(circuit, x)));
  let scores = local;
  let source: Decision['source'] = p.onchain ? 'local-fallback' : 'local-unpublished';
  let agreed: boolean | null = null;
  let error: string | undefined;
  const t0 = performance.now();
  if (p.onchain && pc) {
    try {
      const outs = await Promise.race([
        evalMany(pc, p.onchain.circuits, p.onchain.id, inputs.map(bytesToHex)),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
      ]);
      scores = outs.map((o) => toInt(hexToBytes(o)));
      source = 'x-layer';
      agreed = scores.every((s, i) => s === local[i]);
    } catch (e) {
      error = /^.*/.exec(String((e as Error).message))?.[0]; // first line only; keep local scores, labelled local-fallback
    }
  }
  const top = Math.max(...scores);
  const tied = scores.flatMap((s, i) => (s === top ? [i] : []));
  const pick = tied[tieIndex(seed, ply, tied.length)];
  return {
    action: candidates[pick].action,
    label: candidates[pick].label,
    scores,
    candidates,
    tied: tied.length,
    source,
    ms: Math.round(performance.now() - t0),
    agreed,
    error,
  };
}

// Compiles a weighted feature scorer into a TapeOut NAND netlist (TAP-02 format).
//
//   score = sum_i  w_i * f_i            for w_i >= 0
//         + sum_i |w_i| * (1 - f_i)     for w_i <  0
//
// Negative weights are rewritten as positive weights on the inverted feature. That shifts every
// candidate's score by the same constant, so the ranking (all a strategy needs) is unchanged and
// the circuit only ever does unsigned addition. Inputs are the feature bits (input i = feature i),
// outputs are the score, least significant bit first.

import { NAND, encode, type Element } from './netlist.ts';

export interface Scorer {
  features: string[];
  weights: number[]; // integers, |w| <= 15
}

export interface Compiled {
  netlist: Uint8Array;
  nIn: number;
  nOut: number;
  gates: number;
  maxScore: number;
}

const C0 = 0;
const C1 = 1;

/** Netlist builder with constant folding and NAND de-duplication. */
class Builder {
  els: Element[] = [];
  next: number;
  memo = new Map<string, number>();
  constructor(nIn: number) {
    this.next = 2 + nIn;
  }
  nand(a: number, b: number): number {
    if (a === C0 || b === C0) return C1;
    if (a === C1 && b === C1) return C0;
    if (a > b) [a, b] = [b, a];
    const key = `${a},${b}`;
    const hit = this.memo.get(key);
    if (hit !== undefined) return hit;
    const s = this.next++;
    this.els.push({ op: NAND, ins: [a, b], nOut: 1, firstOut: s });
    this.memo.set(key, s);
    return s;
  }
  not(a: number) {
    if (a === C0) return C1;
    if (a === C1) return C0;
    return this.nand(a, a);
  }
  and(a: number, b: number) {
    return this.not(this.nand(a, b));
  }
  xor(a: number, b: number) {
    if (a === C0) return b;
    if (b === C0) return a;
    if (a === C1) return this.not(b);
    if (b === C1) return this.not(a);
    const n = this.nand(a, b);
    return this.nand(this.nand(a, n), this.nand(b, n));
  }
  or(a: number, b: number) {
    return this.nand(this.not(a), this.not(b));
  }
  /** Full adder, returns [sum, carry]. */
  add3(a: number, b: number, c: number): [number, number] {
    const s1 = this.xor(a, b);
    const sum = this.xor(s1, c);
    const carry = this.or(this.and(a, b), this.and(s1, c));
    return [sum, carry];
  }
  /** Ripple-carry add of two little-endian bit vectors, result width = width. */
  addVec(x: number[], y: number[], width: number): number[] {
    const out: number[] = [];
    let carry = C0;
    for (let i = 0; i < width; i++) {
      const [s, c] = this.add3(x[i] ?? C0, y[i] ?? C0, carry);
      out.push(s);
      carry = c;
    }
    return out;
  }
  /** Emit `sigs` as the circuit's outputs: TAP-02 takes the last nOut signals, so every inverter is
   *  created first and the output NOTs are appended last, contiguous and in order. */
  outputs(sigs: number[]) {
    const inv = sigs.map((s) => this.not(s));
    for (const n of inv) {
      const out = this.next++;
      this.els.push({ op: NAND, ins: [n, n], nOut: 1, firstOut: out });
    }
  }
}

export function compileScorer(sc: Scorer): Compiled {
  const nIn = sc.features.length;
  if (sc.weights.length !== nIn) throw new Error('weights/features length mismatch');
  for (const w of sc.weights) if (!Number.isInteger(w) || Math.abs(w) > 15) throw new Error(`bad weight ${w}`);
  const maxScore = sc.weights.reduce((s, w) => s + Math.abs(w), 0);
  const nOut = Math.max(1, Math.ceil(Math.log2(maxScore + 1)));
  const b = new Builder(nIn);

  let acc: number[] = [];
  sc.weights.forEach((w, i) => {
    if (w === 0) return;
    const f = 2 + i;
    const g = w > 0 ? f : b.not(f);
    const mag = Math.abs(w);
    const term = [0, 1, 2, 3].map((k) => ((mag >> k) & 1 ? g : C0));
    acc = b.addVec(acc, term, nOut);
  });
  while (acc.length < nOut) acc.push(C0);
  b.outputs(acc);
  return { netlist: encode(b.els), nIn, nOut, gates: b.els.length, maxScore };
}

/** Reference (non-circuit) score, used only by tests to check the compiler. */
export function referenceScore(sc: Scorer, bits: number[]): number {
  return sc.weights.reduce((s, w, i) => s + (w >= 0 ? w * bits[i] : -w * (1 - bits[i])), 0);
}

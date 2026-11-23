// TypeScript port of the TAP-02 reference implementation (TapeOutProtocol/TAPs, assets/tap-02/reference.py, MIT).
// Decoder, encoder, well-formedness check, one-beat evaluator and LSB-first bit packing.

export const NAND = 0x00;
export const LATCH = 0x01;
export const REF = 0x02;
const MAX_SIGNALS = 1 << 24;
const MAX_PINS = 1 << 16;
const MAX_GATES = 2 ** 32 - 1;

export class IllFormed extends Error {}

export interface Element {
  op: number;
  ins: number[]; // NAND: [a, b]; LATCH: [d]; REF: ins
  cpu?: string; // REF only, lowercase 0x address
  cid?: bigint; // REF only
  nOut: number;
  firstOut: number;
}

export interface Circuit {
  nIn: number;
  nOut: number;
  elements: Element[];
  nSignals: number;
  subs: Map<string, Circuit>;
  nState: number;
  nGates: number;
  stateBase: number[];
}

export type Resolver = (cpu: string, cid: bigint) => Circuit | undefined;

const refKey = (cpu: string, cid: bigint) => `${cpu.toLowerCase()}:${cid}`;

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (h.length % 2) throw new Error('odd hex length');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function bytesToHex(b: Uint8Array): `0x${string}` {
  return `0x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export function decode(data: Uint8Array, nIn: number): Element[] {
  let p = 0;
  let next = 2 + nIn;
  const els: Element[] = [];
  const take = (k: number) => {
    if (p + k > data.length) throw new IllFormed(`truncated record at byte ${p}`);
    const b = data.subarray(p, p + k);
    p += k;
    return b;
  };
  const u24 = () => {
    const b = take(3);
    return (b[0] << 16) | (b[1] << 8) | b[2];
  };
  while (p < data.length) {
    const op = take(1)[0];
    let e: Element;
    if (op === NAND) e = { op, ins: [u24(), u24()], nOut: 1, firstOut: 0 };
    else if (op === LATCH) e = { op, ins: [u24()], nOut: 1, firstOut: 0 };
    else if (op === REF) {
      const cpu = bytesToHex(take(20));
      let cid = 0n;
      for (const x of take(8)) cid = (cid << 8n) | BigInt(x);
      const ni = take(1)[0];
      const no = take(1)[0];
      const ins: number[] = [];
      for (let i = 0; i < ni; i++) ins.push(u24());
      e = { op, ins, cpu, cid, nOut: no, firstOut: 0 };
    } else throw new IllFormed(`unknown opcode 0x${op.toString(16).padStart(2, '0')} at byte ${p - 1}`);
    e.firstOut = next;
    next += e.nOut;
    els.push(e);
  }
  return els;
}

export function encode(els: Element[]): Uint8Array {
  const out: number[] = [];
  const u24 = (s: number) => out.push((s >> 16) & 0xff, (s >> 8) & 0xff, s & 0xff);
  for (const e of els) {
    out.push(e.op);
    if (e.op === REF) {
      out.push(...hexToBytes(e.cpu!));
      for (let i = 7; i >= 0; i--) out.push(Number((e.cid! >> BigInt(8 * i)) & 0xffn));
      out.push(e.ins.length, e.nOut);
    }
    e.ins.forEach(u24);
  }
  return Uint8Array.from(out);
}

/** Decode and check well-formedness (TAP-02 §3). */
export function load(data: Uint8Array, nIn: number, nOut: number, resolve?: Resolver): Circuit {
  const els = decode(data, nIn);
  const nSig = 2 + nIn + els.reduce((s, e) => s + e.nOut, 0);
  if (nSig > MAX_SIGNALS) throw new IllFormed('more than 2^24 signals');
  if (!(nIn >= 0 && nIn <= MAX_PINS && nOut >= 1 && nOut <= MAX_PINS)) throw new IllFormed('nIn/nOut out of range');
  if (nSig - 2 - nIn < nOut) throw new IllFormed('too few signals for outputs');
  const c: Circuit = { nIn, nOut, elements: els, nSignals: nSig, subs: new Map(), nState: 0, nGates: 0, stateBase: [] };
  for (const e of els) {
    for (const s of e.ins) {
      const limit = e.op === LATCH ? nSig : e.firstOut;
      if (s >= limit) throw new IllFormed(`signal ${s} referenced by element at ${e.firstOut} is not available`);
    }
    c.stateBase.push(c.nState);
    if (e.op === LATCH) c.nState += 1;
    else if (e.op === REF) {
      if (!resolve) throw new IllFormed('REF without a resolver');
      const sub = resolve(e.cpu!, e.cid!);
      if (!sub) throw new IllFormed('REF target is not a circuit of a registered processor');
      if (sub.nIn !== e.ins.length || sub.nOut !== e.nOut) throw new IllFormed('REF arity does not match the target circuit');
      if (sub.nState > MAX_SIGNALS) throw new IllFormed('REF size');
      c.subs.set(refKey(e.cpu!, e.cid!), sub);
      c.nState += sub.nState;
      c.nGates += sub.nGates;
    }
  }
  c.nGates += els.filter((e) => e.op !== REF).length;
  if (c.nState > MAX_SIGNALS || c.nGates > MAX_GATES) throw new IllFormed('size overflow');
  return c;
}

/** One beat (TAP-02 §4). Returns [newState, outputs] as bit arrays. */
export function beat(c: Circuit, state: number[], inputs: number[]): [number[], number[]] {
  if (state.length !== c.nState || inputs.length !== c.nIn) throw new Error('state/input length mismatch');
  const a = [0, 1, ...inputs];
  const newState = state.slice();
  c.elements.forEach((e, i) => {
    const base = c.stateBase[i];
    if (e.op === NAND) a.push(1 - (a[e.ins[0]] & a[e.ins[1]]));
    else if (e.op === LATCH) a.push(state[base]);
    else {
      const sub = c.subs.get(refKey(e.cpu!, e.cid!))!;
      const [ns, outs] = beat(sub, state.slice(base, base + sub.nState), e.ins.map((s) => a[s]));
      newState.splice(base, sub.nState, ...ns);
      a.push(...outs);
    }
  });
  c.elements.forEach((e, i) => {
    if (e.op === LATCH) newState[c.stateBase[i]] = a[e.ins[0]];
  });
  return [newState, a.slice(a.length - c.nOut)];
}

export function pack(bits: number[]): Uint8Array {
  const out = new Uint8Array((bits.length + 7) >> 3);
  bits.forEach((v, i) => {
    if (v) out[i >> 3] |= 1 << (i & 7);
  });
  return out;
}

/** As the deployed evaluator reads inputs and state: missing bytes read as 0; extra bytes and bits are ignored. */
export function unpack(data: Uint8Array, n: number): number[] {
  return Array.from({ length: n }, (_, i) => ((i >> 3) < data.length ? (data[i >> 3] >> (i & 7)) & 1 : 0));
}

/** Convenience: evaluate a combinational circuit on packed bytes, like the contract's eval(). */
export function evalPacked(c: Circuit, inputs: Uint8Array): Uint8Array {
  if (c.nState > 0) throw new Error('has latch: use step');
  return pack(beat(c, [], unpack(inputs, c.nIn))[1]);
}

'use client';
import { client } from '@kavren/circuits/tapeout';

let pc: ReturnType<typeof client> | undefined;
/** Read-only X Layer client for scoring moves with on-chain circuits (no wallet involved). */
export function xLayerClient() {
  pc ??= client('https://rpc.xlayer.tech');
  return pc;
}

export function newSeed() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

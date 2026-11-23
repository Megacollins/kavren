// The Kavren processor on X Layer mainnet (created 2026-11-23, block 76,685,421; see poc/out/mainnet.json).
import type { Address } from 'viem';

export const KAVREN_PROCESSOR = {
  chainId: 196,
  circuits: '0x78e0e9f8898161792b34118c966a5674c3960f49' as Address,
  transistors: '0xcbc0cedc1804a4949cec62106845f15148c20457' as Address,
  createdBlock: 76_685_421,
  createTx: '0x3ae00ceb8565a73d5f021f9f5c71905d15db076fe5c57df12543277405ea4f94',
} as const;

/** Circuits taped out so far. Phase-1 proof-of-concept chess scorers; superseded by the Phase-4 personalities. */
export const PUBLISHED_CIRCUITS = [
  { id: 1n, name: 'Aggressor (PoC)', game: 'chess', gates: 239, tx: '0xfb3d8d8f87524722e08ddba19067dde0f5a53ee4200817e6b412d0e8496b68c5' },
  { id: 2n, name: 'Guardian (PoC)', game: 'chess', gates: 252, tx: '0xbafa89cb19bb89d0df9cb303c9cc3d4cbb00920aa6f9061d3ad96fbfd8611187' },
] as const;

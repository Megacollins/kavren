// The Kavren processor on X Layer mainnet (created 2026-11-23, block 76,685,421; see poc/out/mainnet.json).
import type { Address } from 'viem';

export const KAVREN_PROCESSOR = {
  chainId: 196,
  circuits: '0x78e0e9f8898161792b34118c966a5674c3960f49' as Address,
  transistors: '0xcbc0cedc1804a4949cec62106845f15148c20457' as Address,
  createdBlock: 76_685_421,
  createTx: '0x3ae00ceb8565a73d5f021f9f5c71905d15db076fe5c57df12543277405ea4f94',
} as const;

/** Every circuit taped out on the Kavren processor (ids 1-2 and 3-11 both 2026-11-23; ids 3-11 minted in 0xc111d7dd4f3385cb644e513ed8592ff2eb3991f8250677efcefc49976efc8784). */
export const PUBLISHED_CIRCUITS = [
  { id: 1n, name: 'Aggressor', game: 'chess', gates: 239, tx: '0xfb3d8d8f87524722e08ddba19067dde0f5a53ee4200817e6b412d0e8496b68c5' },
  { id: 2n, name: 'Guardian', game: 'chess', gates: 252, tx: '0xbafa89cb19bb89d0df9cb303c9cc3d4cbb00920aa6f9061d3ad96fbfd8611187' },
  { id: 3n, name: 'Aggressor', game: 'checkers', gates: 185, tx: '0x768724f87804b54b6de57e853b4315763bc6d87b9d868db151a5029d97162757' },
  { id: 4n, name: 'Guardian', game: 'checkers', gates: 242, tx: '0x35ef8e128a2c0ff6ded0bc23755684f99fcf52a223288a7cbd383ea2d442f582' },
  { id: 5n, name: 'Balanced', game: 'checkers', gates: 239, tx: '0x0a2cebe27c5a3ce55c01383a6472f301c0f26b2805b4a410bb76483fe8f6ff1d' },
  { id: 6n, name: 'Aggressor', game: 'ludo', gates: 221, tx: '0xf6bbb093bb54dc0916e41fb200db5cd609aacc8f00c6873ee17628ad95d3f118' },
  { id: 7n, name: 'Guardian', game: 'ludo', gates: 218, tx: '0x6abe0a76f15541bc40769e1e8093553ac84537aff1abfbdc17e5d994d4da5e77' },
  { id: 8n, name: 'Balanced', game: 'ludo', gates: 247, tx: '0xfa94338a7c7f3c2a0a2ff2f20392afb58b4698815072b822b8b72d101d16eac4' },
  { id: 9n, name: 'Aggressor', game: 'pool', gates: 183, tx: '0xee69e3e2dd61ecc6d06509aef0e996a0c36fa41a27ebcf4910bee4e484c07395' },
  { id: 10n, name: 'Guardian', game: 'pool', gates: 289, tx: '0xc93310c9a8612dcbeebc0a061e985118adf3fde40b11b35afa04d5ca47fe0aec' },
  { id: 11n, name: 'Balanced', game: 'pool', gates: 207, tx: '0xa48bb58d1bd7acdf49c1cfe1dc4180f64dbabd6ba8a43ab17986b01562054381' },
] as const;

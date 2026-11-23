// TapeOut on X Layer (chain 196): addresses, ABI fragments and read helpers.
// Addresses and fees were re-read on X Layer mainnet on 2026-11-23; fees are owner-settable,
// so callers must read them live (readFees) and never hard-code them.
// ABI fragments follow NetLayerLabs/Cerebr sdk/src/tapeout/abi.ts (MIT) and TAP-02 §6.

import { createPublicClient, http, parseAbi, defineChain, type Address, type PublicClient, type Hex } from 'viem';

export const xLayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } },
  blockExplorers: { default: { name: 'OKX Explorer', url: 'https://www.okx.com/web3/explorer/xlayer' } },
  contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } },
});

export const FACTORY: Address = '0x1f09daefa827f02cbb40967cc91b259763760761';
// Since the factory upgrade to impl 0x336e…ae2a (between blocks ~74.7M and ~75.7M), createCPU and
// transistor mint are NON-payable and charge their fees in BEM (8 decimals) via transferFrom:
//   createCPU: deployFee BEM to the protocol wallet;  mint: amount*mintPrice + protocolFee BEM.
// tapeout still charges TAPEOUT_FEE in OKB (circuit implementation is frozen).
export const BEM: Address = '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952';
export const PROTOCOL_WALLET: Address = '0x571d447f4f24688eC35Ccf07f1D6993655F6aF15';

export const erc20Abi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
  'function allowance(address, address) view returns (uint256)',
  'function transfer(address, uint256) returns (bool)',
  'function decimals() view returns (uint8)',
]);

export const factoryAbi = parseAbi([
  'function createCPU(string name, string symbol, string story, uint256 transistorSupply, uint256 mintPrice) returns (address transistors, address circuits)',
  'function deployFee() view returns (uint256)',
  'function protocolFee() view returns (uint256)',
  'function cpuCount() view returns (uint256)',
  'function isCPU(address) view returns (bool)',
  'function isSealed() view returns (bool)',
  'event CPUCreated(address indexed circuits, address indexed transistors, address indexed creator, string name, uint256 supply, uint256 mintPrice)',
]);

export const transistorsAbi = parseAbi([
  'function mint(uint256 id, uint256 amount)',
  'function mintPrice() view returns (uint256)',
  'function protocolFee() view returns (uint256)',
  'function supplyCap() view returns (uint256)',
  'function minted() view returns (uint256)',
  'function balanceOf(address, uint256) view returns (uint256)',
]);

export const circuitsAbi = parseAbi([
  'function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)',
  'function TAPEOUT_FEE() view returns (uint256)',
  'function transistors() view returns (address)',
  'function nextId() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function netlist(uint256 id) view returns (bytes)',
  'function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)',
  'function eval(uint256 id, bytes inputs) view returns (bytes)',
  'function step(uint256 id, bytes state, bytes inputs) view returns (bytes newState, bytes outputs)',
  'event TapedOut(uint256 indexed circuitId, address indexed author, uint32 gateCount, uint32 nState)',
]);

export const NAND_ID = 0n;
export const LATCH_ID = 1n;

export function client(rpc = 'https://rpc.xlayer.tech'): PublicClient {
  return createPublicClient({ chain: xLayer, transport: http(rpc, { timeout: 15_000, retryCount: 1 }) }) as PublicClient;
}

export async function readFactoryFees(pc: PublicClient) {
  const [deployFee, protocolFee, sealed] = await Promise.all([
    pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'deployFee' }),
    pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'protocolFee' }),
    pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isSealed' }),
  ]);
  return { deployFee, protocolFee, sealed };
}

/** Evaluate one circuit on many packed inputs in a single RPC round trip (Multicall3). */
export async function evalMany(pc: PublicClient, circuits: Address, id: bigint, inputs: Hex[]): Promise<Hex[]> {
  const res = await pc.multicall({
    allowFailure: false,
    contracts: inputs.map((x) => ({ address: circuits, abi: circuitsAbi, functionName: 'eval' as const, args: [id, x] as const })),
  });
  return res as Hex[];
}

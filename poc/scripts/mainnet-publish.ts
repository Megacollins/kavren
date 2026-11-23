// Creates the Kavren processor on X Layer MAINNET and tapes out the PoC chess circuits.
//
//   node scripts/mainnet-publish.ts                     preflight only: reads fees + balances, simulates, sends nothing
//   node scripts/mainnet-publish.ts --broadcast         sends the transactions (asks nothing further: run preflight first)
//
// The deployer key is read from KAVREN_DEPLOYER_KEY in poc/.env (git-ignored) and is never printed.
// Fees are read live. Needs on X Layer: BEM = deployFee + mint protocolFee (+ mintPrice*NAND), and
// OKB = TAPEOUT_FEE per circuit + gas. Resumable: set KAVREN_CIRCUITS to reuse an existing processor.

import { createWalletClient, http, parseEventLogs, formatEther, formatUnits, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { compileScorer } from '../src/compiler.ts';
import { PERSONALITIES } from '../src/chess.ts';
import { bytesToHex } from '../src/netlist.ts';
import { xLayer, client, FACTORY, BEM, erc20Abi, factoryAbi, transistorsAbi, circuitsAbi, NAND_ID, readFactoryFees } from '../src/tapeout.ts';

const BROADCAST = process.argv.includes('--broadcast');
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/); if (m) process.env[m[1]] ??= m[2]; }
const key = process.env.KAVREN_DEPLOYER_KEY as `0x${string}` | undefined;
if (!key) { console.error('Set KAVREN_DEPLOYER_KEY in poc/.env (0x-prefixed). Nothing was sent.'); process.exit(1); }
const account = privateKeyToAccount(key);
// REHEARSAL_RPC points everything at a local fork instead of mainnet (used to rehearse --broadcast).
const RPC = process.env.REHEARSAL_RPC ?? 'https://rpc.xlayer.tech';
const pc = client(RPC);
const wc = createWalletClient({ account, chain: xLayer, transport: http(RPC) });

// Processor terms (decide before broadcasting).
const NAME = 'Kavren';
const SYMBOL = 'KVRN';
const STORY = 'Kavren circuit opponents: game strategies taped out as NAND logic. Players publish their own.';
const SUPPLY = 10_000_000n; // >= 10,000 so the TapeOut app lists it
const MINT_PRICE = 0n; // BEM base units per transistor (8 decimals). 0 = players pay only TapeOut's protocol fee.

const compiled = Object.entries(PERSONALITIES).map(([name, sc]) => ({ name, ...compileScorer(sc) }));
const need = BigInt(compiled.reduce((s, c) => s + c.gates, 0));
const fees = await readFactoryFees(pc);
const [bemBal, okbBal, gasPrice] = await Promise.all([
  pc.readContract({ address: BEM, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }),
  pc.getBalance({ address: account.address }),
  pc.getGasPrice(),
]);
const MINT_PROTOCOL_FEE = fees.protocolFee; // copied into each new processor at creation
const TAPEOUT_FEE = 1_300_000_000_000_000n; // read again from the processor before each tapeout
const bemNeed = fees.deployFee + need * MINT_PRICE + MINT_PROTOCOL_FEE;
const gasBudget = (760_000n + 2n * 50_000n + 175_000n + BigInt(compiled.length) * 950_000n) * gasPrice * 2n;
const okbNeed = BigInt(compiled.length) * TAPEOUT_FEE + gasBudget;

console.log(`deployer        ${account.address}`);
console.log(`factory sealed  ${fees.sealed} (upgradeable: fees can change, re-run preflight right before broadcasting)`);
console.log(`BEM  have ${formatUnits(bemBal, 8)}  need ${formatUnits(bemNeed, 8)}  (deploy ${formatUnits(fees.deployFee, 8)} + mint fee ${formatUnits(MINT_PROTOCOL_FEE, 8)} + ${need} NAND x ${MINT_PRICE})`);
console.log(`OKB  have ${formatEther(okbBal)}  need ~${formatEther(okbNeed)}  (${compiled.length} tapeouts x 0.0013 + gas at ${gasPrice} wei, 2x margin)`);
console.log(`circuits        ${compiled.map((c) => `${c.name} ${c.gates} NAND`).join(', ')}`);
console.log(`terms           ${NAME}/${SYMBOL}, supply ${SUPPLY}, mintPrice ${MINT_PRICE}`);
const enough = bemBal >= bemNeed && okbBal >= okbNeed;
if (!enough) { console.log('\nNOT ENOUGH FUNDS. Nothing was sent.'); process.exit(1); }
if (!BROADCAST) {
  // Simulate the first step against live mainnet state.
  if (!process.env.KAVREN_CIRCUITS) {
    try {
      await pc.simulateContract({ account, address: FACTORY, abi: factoryAbi, functionName: 'createCPU', args: [NAME, SYMBOL, STORY, SUPPLY, MINT_PRICE] });
      console.log('\nsimulate createCPU: OK');
    } catch (e: any) {
      console.log(`\nsimulate createCPU: ${e.shortMessage ?? e.message} (expected if BEM is not yet approved; --broadcast approves first)`);
    }
  }
  console.log('Preflight only. Nothing was sent. Re-run with --broadcast to publish.');
  process.exit(0);
}

const record: Record<string, unknown> = { chainId: 196, deployer: account.address, startedAt: new Date().toISOString(), txs: [] as unknown[] };
const txs = record.txs as unknown[];
mkdirSync('out', { recursive: true });
const save = () => writeFileSync(process.env.REHEARSAL_RPC ? 'out/rehearsal.json' : 'out/mainnet.json', JSON.stringify(record, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
async function send(label: string, req: any) {
  const hash = await wc.writeContract(req);
  console.log(`${label}: ${hash}`);
  const r = await pc.waitForTransactionReceipt({ hash });
  txs.push({ label, hash, block: r.blockNumber, gasUsed: r.gasUsed, status: r.status });
  save();
  if (r.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  return r;
}

let circuits = process.env.KAVREN_CIRCUITS as Address | undefined;
let transistors: Address;
if (!circuits) {
  await send('approve BEM -> factory', { address: BEM, abi: erc20Abi, functionName: 'approve', args: [FACTORY, fees.deployFee] });
  const r = await send('createCPU', { address: FACTORY, abi: factoryAbi, functionName: 'createCPU', args: [NAME, SYMBOL, STORY, SUPPLY, MINT_PRICE] });
  const ev = parseEventLogs({ abi: factoryAbi, logs: r.logs, eventName: 'CPUCreated' })[0].args;
  circuits = ev.circuits as Address;
  transistors = ev.transistors as Address;
} else {
  transistors = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'transistors' });
}
record.processor = { circuits, transistors };
save();

const [mintPrice, pf] = await Promise.all([
  pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'mintPrice' }),
  pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'protocolFee' }),
]);
const have = await pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'balanceOf', args: [account.address, NAND_ID] });
if (have < need) {
  const amt = need - have;
  await send('approve BEM -> transistors', { address: BEM, abi: erc20Abi, functionName: 'approve', args: [transistors, amt * mintPrice + pf] });
  await send(`mint ${amt} NAND`, { address: transistors, abi: transistorsAbi, functionName: 'mint', args: [NAND_ID, amt] });
}

const fee = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'TAPEOUT_FEE' });
const published: unknown[] = [];
for (const c of compiled) {
  const r = await send(`tapeout ${c.name}`, { address: circuits, abi: circuitsAbi, functionName: 'tapeout', args: [bytesToHex(c.netlist), c.nIn, c.nOut], value: fee });
  const id = parseEventLogs({ abi: circuitsAbi, logs: r.logs, eventName: 'TapedOut' })[0].args.circuitId;
  const back = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'netlist', args: [id] });
  published.push({ name: c.name, id, gates: c.gates, netlistMatches: back.toLowerCase() === bytesToHex(c.netlist) });
}
record.circuits = published;
record.finishedAt = new Date().toISOString();
save();
console.log(`\nDone. Processor ${circuits}. Record in ${process.env.REHEARSAL_RPC ? "out/rehearsal.json" : "out/mainnet.json"}`);

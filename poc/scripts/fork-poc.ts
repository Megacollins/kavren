// Phase-1 proof on an anvil fork of X Layer mainnet. Nothing is broadcast to a public chain.
//   anvil --fork-url https://rpc.xlayer.tech --port 8561 --chain-id 196 --auto-impersonate
//   FORK_RPC=http://127.0.0.1:8561 node scripts/fork-poc.ts
//
// 1. create the Kavren processor through the real TapeOut factory (fee paid in BEM)
// 2. mint NAND transistors (fee paid in BEM)
// 3. tape out the Aggressor and Guardian chess circuits compiled by src/compiler.ts (fee paid in OKB)
// 4. read the netlists back and check them byte for byte
// 5. run eval() on the chain for all 256 inputs of each circuit and compare with the local TAP-02 evaluator

import { createWalletClient, http, parseEventLogs, formatEther, formatUnits, type Address, type Hex } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { writeFileSync, mkdirSync } from 'node:fs';
import { compileScorer } from '../src/compiler.ts';
import { PERSONALITIES } from '../src/chess.ts';
import { load, evalPacked, pack, bytesToHex } from '../src/netlist.ts';
import { xLayer, client, FACTORY, BEM, PROTOCOL_WALLET, erc20Abi, factoryAbi, transistorsAbi, circuitsAbi, NAND_ID, readFactoryFees, evalMany } from '../src/tapeout.ts';

const RPC = process.env.FORK_RPC ?? 'http://127.0.0.1:8561';
// A fresh random key each run, funded only on the local fork. (Anvil's well-known dev account #0 carries an
// EIP-7702 delegation on X Layer mainnet, so ERC-1155 mints to it revert with ERC1155InvalidReceiver.)
const account = privateKeyToAccount(generatePrivateKey());
const pc = client(RPC);
const wc = createWalletClient({ account, chain: xLayer, transport: http(RPC) });
const bigJson = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x), 2);

const report: Record<string, unknown> = { rpc: RPC, forkedAtBlock: String(await pc.getBlockNumber()), steps: [] as unknown[] };
const steps = report.steps as unknown[];
let failures = 0;
function check(name: string, ok: boolean, detail: unknown = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  ' + bigJson(detail).replace(/\s+/g, ' ') : ''}`);
  if (!ok) failures++;
}
const bem = () => pc.readContract({ address: BEM, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] });
const okb = () => pc.getBalance({ address: account.address });

async function send(label: string, req: any) {
  const [b0, o0] = await Promise.all([bem(), okb()]);
  const hash = await wc.writeContract(req);
  const r = await pc.waitForTransactionReceipt({ hash });
  const [b1, o1] = await Promise.all([bem(), okb()]);
  const gasCost = r.gasUsed * r.effectiveGasPrice;
  const row = { label, gasUsed: r.gasUsed, bemSpent: formatUnits(b0 - b1, 8), okbSpentExGas: formatEther(o0 - o1 - gasCost), status: r.status };
  steps.push(row);
  check(`${label}  gas ${r.gasUsed}, BEM ${row.bemSpent}, OKB ${row.okbSpentExGas} (+gas)`, r.status === 'success');
  return r;
}

await pc.request({ method: 'anvil_setBalance' as any, params: [account.address, '0x56BC75E2D63100000'] as any });
// --- fork-only funding: move 10 BEM from TapeOut's fee wallet to the dev account (impersonated on anvil) ---
await pc.request({ method: 'anvil_setBalance' as any, params: [PROTOCOL_WALLET, '0x56BC75E2D63100000'] as any });
const whale = createWalletClient({ account: PROTOCOL_WALLET, chain: xLayer, transport: http(RPC) });
await pc.waitForTransactionReceipt({ hash: await whale.writeContract({ address: BEM, abi: erc20Abi, functionName: 'transfer', args: [account.address, 10n * 10n ** 8n] } as any) });
check('fork funding: 10 BEM', (await bem()) >= 10n * 10n ** 8n);

// --- fees, read live ---
const fees = await readFactoryFees(pc);
report.factoryFees = { deployFeeBEM: formatUnits(fees.deployFee, 8), protocolFeeBEM: formatUnits(fees.protocolFee, 8), sealed: fees.sealed };
console.log(`factory: deployFee ${formatUnits(fees.deployFee, 8)} BEM, protocolFee ${formatUnits(fees.protocolFee, 8)} BEM, sealed ${fees.sealed}`);

// --- 1. create the processor ---
const SUPPLY = 10_000_000n;
const MINT_PRICE = 0n; // in BEM base units (8 decimals). PoC value; final terms are decided before mainnet.
await send('approve BEM -> factory', { address: BEM, abi: erc20Abi, functionName: 'approve', args: [FACTORY, fees.deployFee] });
const r1 = await send('createCPU', {
  address: FACTORY, abi: factoryAbi, functionName: 'createCPU',
  args: ['Kavren', 'KVRN', 'Kavren circuit opponents: game strategies taped out as NAND logic.', SUPPLY, MINT_PRICE],
});
const created = parseEventLogs({ abi: factoryAbi, logs: r1.logs, eventName: 'CPUCreated' })[0].args;
const circuits = created.circuits as Address;
const transistors = created.transistors as Address;
check('processor registered with the factory', await pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isCPU', args: [circuits] }), { circuits, transistors });
report.processor = { circuits, transistors };

// --- 2. mint NAND ---
const compiled = Object.entries(PERSONALITIES).map(([name, sc]) => ({ name, ...compileScorer(sc) }));
const need = BigInt(compiled.reduce((s, c) => s + c.gates, 0));
const [mintPrice, tProtocolFee] = await Promise.all([
  pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'mintPrice' }),
  pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'protocolFee' }),
]);
await send('approve BEM -> transistors', { address: BEM, abi: erc20Abi, functionName: 'approve', args: [transistors, need * mintPrice + tProtocolFee] });
await send(`mint ${need} NAND`, { address: transistors, abi: transistorsAbi, functionName: 'mint', args: [NAND_ID, need] });
check('NAND balance', (await pc.readContract({ address: transistors, abi: transistorsAbi, functionName: 'balanceOf', args: [account.address, NAND_ID] })) === need);

// --- 3-5. tape out, read back, verify on chain ---
const tapeoutFee = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'TAPEOUT_FEE' });
report.fees = { mintPriceBEM: formatUnits(mintPrice, 8), mintProtocolFeeBEM: formatUnits(tProtocolFee, 8), tapeoutFeeOKB: formatEther(tapeoutFee) };
const out: unknown[] = [];
for (const c of compiled) {
  const r = await send(`tapeout ${c.name} (${c.gates} NAND)`, {
    address: circuits, abi: circuitsAbi, functionName: 'tapeout', args: [bytesToHex(c.netlist), c.nIn, c.nOut], value: tapeoutFee,
  });
  const id = parseEventLogs({ abi: circuitsAbi, logs: r.logs, eventName: 'TapedOut' })[0].args.circuitId;
  const onchain = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'netlist', args: [id] });
  check(`${c.name} #${id}: netlist read back byte for byte`, onchain.toLowerCase() === bytesToHex(c.netlist));
  check(`${c.name} #${id}: owned by the author`, (await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'ownerOf', args: [id] })) === account.address);
  const info = await pc.readContract({ address: circuits, abi: circuitsAbi, functionName: 'circuitInfo', args: [id] });
  check(`${c.name} #${id}: circuitInfo`, info[0] === c.nIn && info[1] === c.nOut && info[2] === 0 && info[3] === c.gates, info);

  // Local evaluation of the bytes READ FROM CHAIN vs on-chain eval(), all 256 inputs.
  const local = load(Uint8Array.from(Buffer.from(onchain.slice(2), 'hex')), c.nIn, c.nOut);
  const inputs: Hex[] = Array.from({ length: 256 }, (_, x) => bytesToHex(pack(Array.from({ length: 8 }, (_, i) => (x >> i) & 1))));
  const t0 = performance.now();
  const chainOut = await evalMany(pc, circuits, id, inputs);
  const ms = Math.round(performance.now() - t0);
  const mismatches = inputs.filter((x, i) => chainOut[i].toLowerCase() !== bytesToHex(evalPacked(local, Uint8Array.from(Buffer.from(x.slice(2), 'hex'))))).length;
  check(`${c.name} #${id}: on-chain eval == local TAP-02 eval on 256/256 inputs (one multicall, ${ms} ms)`, mismatches === 0, { mismatches });
  const evalGas = await pc.estimateContractGas({ address: circuits, abi: circuitsAbi, functionName: 'eval', args: [id, '0xff'], account: account.address });
  out.push({ name: c.name, id, gates: c.gates, nIn: c.nIn, nOut: c.nOut, bytes: c.netlist.length, evalGas });
}
report.circuits = out;
mkdirSync('out', { recursive: true });
writeFileSync('out/fork-poc.json', bigJson(report));
console.log(`\n${failures ? failures + ' FAILED' : 'ALL PASS'}: report in out/fork-poc.json`);
process.exit(failures ? 1 : 0);

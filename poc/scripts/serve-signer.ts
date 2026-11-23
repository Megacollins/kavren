// Local page that publishes the Kavren processor + PoC circuits with the user's own browser wallet.
// The key never leaves the wallet. This server only serves the page, the prepared calldata (plan.json),
// proxies read-only RPC calls, and saves the transaction record the page posts back.
//   node scripts/serve-signer.ts            -> http://localhost:5310  (X Layer mainnet)
//   RPC=http://127.0.0.1:8561 node scripts/serve-signer.ts   (fork rehearsal; record goes to out/rehearsal-browser.json)

import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const OUT = fileURLToPath(new URL('../out/', import.meta.url));
import { encodeFunctionData, toHex, toFunctionSelector, toEventSelector } from 'viem';
import { compileScorer } from '../src/compiler.ts';
import { PERSONALITIES } from '../src/chess.ts';
import { bytesToHex } from '../src/netlist.ts';
import { client, FACTORY, BEM, factoryAbi, circuitsAbi, transistorsAbi, erc20Abi, NAND_ID, readFactoryFees } from '../src/tapeout.ts';

const PORT = Number(process.env.PORT ?? 5310);
const RPC = process.env.RPC ?? 'https://rpc.xlayer.tech';
const REHEARSAL = RPC !== 'https://rpc.xlayer.tech';
const pc = client(RPC);

const NAME = 'Kavren';
const SYMBOL = 'KVRN';
const STORY = 'Kavren circuit opponents: game strategies taped out as NAND logic. Players publish their own.';
const SUPPLY = 10_000_000n;
const MINT_PRICE = 0n;

async function plan() {
  const fees = await readFactoryFees(pc);
  const compiled = Object.entries(PERSONALITIES).map(([name, sc]) => ({ name, ...compileScorer(sc) }));
  const nand = BigInt(compiled.reduce((s, c) => s + c.gates, 0));
  return {
    rehearsal: REHEARSAL,
    chainId: 196,
    factory: FACTORY,
    bem: BEM,
    deployFee: toHex(fees.deployFee),
    mintProtocolFee: toHex(fees.protocolFee), // copied into a new processor at creation; re-read from it before minting
    nand: Number(nand),
    terms: { NAME, SYMBOL, SUPPLY: SUPPLY.toString(), MINT_PRICE: MINT_PRICE.toString() },
    sel: Object.fromEntries(
      ['balanceOf(address)', 'allowance(address,address)', 'approve(address,uint256)', 'mintPrice()', 'protocolFee()', 'TAPEOUT_FEE()', 'netlist(uint256)', 'ownerOf(uint256)', 'isCPU(address)']
        .map((s) => [s.split('(')[0], toFunctionSelector(s)]),
    ),
    nandBalanceOf: toFunctionSelector('balanceOf(address,uint256)'),
    topics: {
      CPUCreated: toEventSelector('CPUCreated(address,address,address,string,uint256,uint256)'),
      TapedOut: toEventSelector('TapedOut(uint256,address,uint32,uint32)'),
    },
    calls: {
      approveFactory: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [FACTORY, fees.deployFee] }),
      createCPU: encodeFunctionData({ abi: factoryAbi, functionName: 'createCPU', args: [NAME, SYMBOL, STORY, SUPPLY, MINT_PRICE] }),
      mint: encodeFunctionData({ abi: transistorsAbi, functionName: 'mint', args: [NAND_ID, nand] }),
      tapeouts: compiled.map((c) => ({
        name: c.name,
        gates: c.gates,
        netlist: bytesToHex(c.netlist),
        data: encodeFunctionData({ abi: circuitsAbi, functionName: 'tapeout', args: [bytesToHex(c.netlist), c.nIn, c.nOut] }),
      })),
    },
  };
}

const page = readFileSync(new URL('../signer/index.html', import.meta.url), 'utf8');
createServer(async (req, res) => {
  try {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    } else if (req.url === '/plan.json') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await plan()));
    } else if (req.url === '/rpc' && req.method === 'POST') {
      // read-only proxy (eth_call, receipts, balances); the page never sends transactions here
      const body = await new Promise<string>((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
      const m = JSON.parse(body).method as string;
      // On mainnet only reads pass. In a fork rehearsal the page's test provider also sends through here
      // (anvil --auto-impersonate signs for any address), so the page can be exercised without a real wallet.
      if (!REHEARSAL && !/^eth_(call|getBalance|getTransactionReceipt|blockNumber|chainId|gasPrice)$/.test(m)) { res.writeHead(403).end(); return; }
      const up = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      res.writeHead(200, { 'content-type': 'application/json' }).end(await up.text());
    } else if (req.url === '/record' && req.method === 'POST') {
      const body = await new Promise<string>((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
      mkdirSync(OUT, { recursive: true });
      writeFileSync(OUT + (REHEARSAL ? 'rehearsal-browser.json' : 'mainnet.json'), JSON.stringify(JSON.parse(body), null, 2));
      res.writeHead(204).end();
    } else res.writeHead(404).end();
  } catch (e: any) {
    res.writeHead(500).end(String(e?.message ?? e));
  }
}).listen(PORT, () => console.log(`signer on http://localhost:${PORT} (${REHEARSAL ? 'REHEARSAL ' + RPC : 'X Layer mainnet'})`));

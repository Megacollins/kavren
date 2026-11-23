// Publishes every not-yet-published Kavren personality to the existing Kavren processor on X Layer,
// signed in the owner's browser wallet. The key never leaves the wallet.
//   node tools/publish/serve.ts                       -> http://localhost:5312 (X Layer mainnet)
//   RPC=http://127.0.0.1:8561 REHEARSAL_AS=0x... node tools/publish/serve.ts   (fork rehearsal as that address)
// The page is idempotent: before each tapeout it reads the processor's circuits and skips any whose
// netlist is already there, so it can be stopped and resumed safely.

import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, toFunctionSelector, toEventSelector } from 'viem';
import { PERSONALITIES, compileScorer, bytesToHex, KAVREN_PROCESSOR, BEM, circuitsAbi, transistorsAbi, erc20Abi, NAND_ID } from '@kavren/circuits';

const PORT = Number(process.env.PORT ?? 5312);
const RPC = process.env.RPC ?? 'https://rpc.xlayer.tech';
const REHEARSAL = RPC !== 'https://rpc.xlayer.tech';
const OUT = fileURLToPath(new URL('../../poc/out/', import.meta.url));

const todo = PERSONALITIES.filter((p) => !p.onchain).map((p) => {
  const c = compileScorer(p.scorer);
  return {
    key: p.key,
    name: p.name,
    game: p.game,
    gates: c.gates,
    nIn: c.nIn,
    nOut: c.nOut,
    netlist: bytesToHex(c.netlist),
    data: encodeFunctionData({ abi: circuitsAbi, functionName: 'tapeout', args: [bytesToHex(c.netlist), c.nIn, c.nOut] }),
  };
});
const nand = todo.reduce((s, t) => s + t.gates, 0);

const plan = {
  rehearsal: REHEARSAL,
  rehearsalAs: process.env.REHEARSAL_AS ?? null,
  processor: KAVREN_PROCESSOR,
  bem: BEM,
  nand,
  todo,
  calls: { mint: encodeFunctionData({ abi: transistorsAbi, functionName: 'mint', args: [NAND_ID, BigInt(nand)] }) },
  approveSel: toFunctionSelector('approve(address,uint256)'),
  sel: Object.fromEntries(
    ['balanceOf(address)', 'allowance(address,address)', 'mintPrice()', 'protocolFee()', 'TAPEOUT_FEE()', 'netlist(uint256)', 'nextId()', 'ownerOf(uint256)']
      .map((s) => [s.split('(')[0], toFunctionSelector(s)]),
  ),
  nandBalanceOf: toFunctionSelector('balanceOf(address,uint256)'),
  tapedOut: toEventSelector('TapedOut(uint256,address,uint32,uint32)'),
};
void erc20Abi;

const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const body = (req: import('node:http').IncomingMessage) => new Promise<string>((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });

createServer(async (req, res) => {
  try {
    if (req.url === '/' || req.url === '/index.html') res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    else if (req.url === '/plan.json') res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(plan));
    else if (req.url === '/rpc' && req.method === 'POST') {
      const b = await body(req);
      const m = JSON.parse(b).method as string;
      // Mainnet: reads only. Rehearsal: anvil signs for the impersonated address, so sends pass too.
      if (!REHEARSAL && !/^eth_(call|getBalance|getTransactionReceipt|blockNumber|chainId|gasPrice)$/.test(m)) { res.writeHead(403).end(); return; }
      const up = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: b });
      res.writeHead(200, { 'content-type': 'application/json' }).end(await up.text());
    } else if (req.url === '/record' && req.method === 'POST') {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(OUT + (REHEARSAL ? 'publish-2-rehearsal.json' : 'publish-2-mainnet.json'), JSON.stringify(JSON.parse(await body(req)), null, 2));
      res.writeHead(204).end();
    } else res.writeHead(404).end();
  } catch (e: any) {
    res.writeHead(500).end(String(e?.message ?? e));
  }
}).listen(PORT, () => console.log(`publish page on http://localhost:${PORT} (${REHEARSAL ? 'REHEARSAL ' + RPC : 'X Layer mainnet'}), ${todo.length} circuits, ${nand} NAND`));

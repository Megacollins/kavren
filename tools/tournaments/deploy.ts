// Deploys KavrenTournaments to X Layer from the organizer wallet in apps/server/.env.
//   node tools/tournaments/deploy.ts              preflight: balances, gas estimate; sends nothing
//   node tools/tournaments/deploy.ts --broadcast   deploys, then appends TOURNAMENTS_ADDRESS to apps/server/.env
// Admin (can add/remove organizers) = the Kavren owner wallet; organizer = the server's wallet.
// RPC overrides the chain (used to rehearse against a local chain with id 196).
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, formatEther, type Hex, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const ADMIN: Address = '0x7d6c05edac00af30054659ad65e10481be3f4997'; // owner of the Kavren processor
const ENV = new URL('../../apps/server/.env', import.meta.url);
const env = Object.fromEntries(readFileSync(ENV, 'utf8').split(/\r?\n/).flatMap((l) => (/^[A-Z_]+=/.test(l) ? [[l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]] : [])));
if (env.TOURNAMENTS_ADDRESS && !process.env.RPC) { console.log(`Already deployed: ${env.TOURNAMENTS_ADDRESS}. Nothing to do.`); process.exit(0); }
const RPC = process.env.RPC ?? 'https://rpc.xlayer.tech';
const rehearsal = RPC !== 'https://rpc.xlayer.tech';
const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const account = privateKeyToAccount(env.ORGANIZER_KEY as Hex);
const pc = createPublicClient({ chain, transport: http(RPC), pollingInterval: 1000 });
const wc = createWalletClient({ account, chain, transport: http(RPC) });
const art = JSON.parse(readFileSync(new URL('../../contracts/out/KavrenTournaments.sol/KavrenTournaments.json', import.meta.url), 'utf8'));

const [bal, gasPrice, cid] = await Promise.all([pc.getBalance({ address: account.address }), pc.getGasPrice(), pc.getChainId()]);
if (cid !== 196) throw new Error(`wrong chain ${cid}`);
const gas = await pc.estimateGas({ account: account.address, data: (art.bytecode.object + encodeArgs()) as Hex });
const cost = gas * gasPrice;
console.log(`${rehearsal ? 'REHEARSAL ' + RPC : 'X Layer mainnet'}`);
console.log(`organizer ${account.address}  balance ${formatEther(bal)} OKB`);
console.log(`admin     ${ADMIN}`);
console.log(`deploy gas ${gas} x ${gasPrice} wei = ${formatEther(cost)} OKB`);
if (bal < cost * 2n) { console.log('Not enough OKB in the organizer wallet. Nothing was sent.'); process.exit(1); }
if (!process.argv.includes('--broadcast')) { console.log('Preflight only. Nothing was sent.'); process.exit(0); }

const hash = await wc.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args: [ADMIN, account.address] });
console.log('deploy tx', hash);
const r = await pc.waitForTransactionReceipt({ hash });
if (r.status !== 'success' || !r.contractAddress) throw new Error('deploy failed');
const [admin, isOrg] = await Promise.all([
  pc.readContract({ address: r.contractAddress, abi: art.abi, functionName: 'admin' }),
  pc.readContract({ address: r.contractAddress, abi: art.abi, functionName: 'organizers', args: [account.address] }),
]);
console.log(`deployed ${r.contractAddress} (block ${r.blockNumber}); admin ${admin}; organizer set: ${isOrg}`);
if (!rehearsal) {
  appendFileSync(ENV, `TOURNAMENTS_ADDRESS=${r.contractAddress}\n`);
  mkdirSync(new URL('../../contracts/deployments/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../contracts/deployments/196.json', import.meta.url), JSON.stringify({
    chainId: 196, contract: 'KavrenTournaments', address: r.contractAddress, tx: hash, block: Number(r.blockNumber),
    admin: ADMIN, organizer: account.address, deployedAt: new Date().toISOString(),
  }, null, 2) + '\n');
  console.log('saved TOURNAMENTS_ADDRESS to apps/server/.env and contracts/deployments/196.json');
}

function encodeArgs() {
  const pad = (a: string) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  return pad(ADMIN) + pad(account.address);
}

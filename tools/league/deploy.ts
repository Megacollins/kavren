// Deploys KavrenLeague to X Layer from the organizer wallet in apps/server/.env.
//   node tools/league/deploy.ts              preflight: ownership, balance, gas estimate; sends nothing
//   node tools/league/deploy.ts --broadcast  deploys, then appends LEAGUE_ADDRESS to apps/server/.env
// Admin = the Kavren owner wallet (also the owner of the house circuits); organizer = the server's wallet.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, formatEther, encodeDeployData, type Hex, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { KAVREN_PROCESSOR, PUBLISHED_CIRCUITS, circuitsAbi } from '../../packages/circuits/src/index.ts';

const ADMIN: Address = '0x7d6c05edac00af30054659ad65e10481be3f4997';
const ENV = new URL('../../apps/server/.env', import.meta.url);
const env = Object.fromEntries(readFileSync(ENV, 'utf8').split(/\r?\n/).flatMap((l) => (/^[A-Z_]+=/.test(l) ? [[l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]] : [])));
if (env.LEAGUE_ADDRESS) { console.log(`Already deployed: ${env.LEAGUE_ADDRESS}. Nothing to do.`); process.exit(0); }
const RPC = 'https://rpc.xlayer.tech';
const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const account = privateKeyToAccount(env.ORGANIZER_KEY as Hex);
const pc = createPublicClient({ chain, transport: http(RPC), pollingInterval: 1000 });
const wc = createWalletClient({ account, chain, transport: http(RPC) });
const art = JSON.parse(readFileSync(new URL('../../contracts/out/KavrenLeague.sol/KavrenLeague.json', import.meta.url), 'utf8'));
const args = [KAVREN_PROCESSOR.circuits, ADMIN, account.address] as const;

if ((await pc.getChainId()) !== 196) throw new Error('wrong chain');
for (const c of PUBLISHED_CIRCUITS) {
  const owner = (await pc.readContract({ address: KAVREN_PROCESSOR.circuits, abi: circuitsAbi, functionName: 'ownerOf', args: [c.id] })) as string;
  if (owner.toLowerCase() !== ADMIN) throw new Error(`circuit #${c.id} is owned by ${owner}, not the admin; it could not be entered as a house circuit`);
}
console.log(`all ${PUBLISHED_CIRCUITS.length} house circuits are owned by the admin ${ADMIN}`);
const [bal, gasPrice] = await Promise.all([pc.getBalance({ address: account.address }), pc.getGasPrice()]);
const gas = await pc.estimateGas({ account: account.address, data: encodeDeployData({ abi: art.abi, bytecode: art.bytecode.object, args }) });
console.log(`organizer ${account.address}  balance ${formatEther(bal)} OKB; deploy ${gas} gas = ${formatEther(gas * gasPrice)} OKB`);
if (bal < gas * gasPrice * 2n) { console.log('Not enough OKB in the organizer wallet. Nothing was sent.'); process.exit(1); }
if (!process.argv.includes('--broadcast')) { console.log('Preflight only. Nothing was sent.'); process.exit(0); }

const hash = await wc.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args });
console.log('deploy tx', hash);
const r = await pc.waitForTransactionReceipt({ hash });
if (r.status !== 'success' || !r.contractAddress) throw new Error('deploy failed');
appendFileSync(ENV, `\nLEAGUE_ADDRESS=${r.contractAddress}\n`);
writeFileSync(new URL('../../contracts/deployments/196-league.json', import.meta.url), JSON.stringify({
  chainId: 196, contract: 'KavrenLeague', address: r.contractAddress, tx: hash, block: Number(r.blockNumber),
  processor: KAVREN_PROCESSOR.circuits, admin: ADMIN, organizer: account.address, deployedAt: new Date().toISOString(),
}, null, 2) + '\n');
console.log(`deployed ${r.contractAddress} (block ${r.blockNumber}); saved to apps/server/.env and contracts/deployments/196-league.json`);

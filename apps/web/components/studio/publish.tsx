'use client';

// Publishing a Studio circuit from the player's own wallet:
// 1. transistors: a free gift from the Kavren faucet, or mint your own (0.01 BEM protocol fee)
// 2. tapeout on the Kavren processor (TapeOut's 0.0013 OKB fee, paid by the player)
// 3. register: the server checks the chain and lists it in the gallery

import { useEffect, useState } from 'react';
import { encodeFunctionData, parseAbi, toHex } from 'viem';
import { compileScorer, bytesToHex, KAVREN_PROCESSOR, BEM, type Personality } from '@kavren/circuits';
import { connectXLayer } from '@/lib/wallet';
import { api } from '@/lib/api';
import { useAccount } from '../account';
import { useToast } from '../toast';

const RPC = 'https://rpc.xlayer.tech';
const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
const TAPEOUT_FEE = 1_300_000_000_000_000n; // the Kavren processor's TAPEOUT_FEE (read on chain 2026-11-23)
const TAPED_OUT_TOPIC = '0xc11215e417669c143c8a07aeb778034c0a0a85ebdf305d64a629b19a7a9ce031'; // keccak256('TapedOut(uint256,address,uint32,uint32)')
const abi = parseAbi([
  'function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)',
  'function mint(uint256 id, uint256 amount)',
  'function approve(address, uint256) returns (bool)',
]);

async function rpc(method: string, params: unknown[]) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
const pad = (h: string) => h.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const call = (to: string, data: string) => rpc('eth_call', [{ to, data }, 'latest']);
async function receipt(hash: string) {
  for (let i = 0; i < 120; i++) {
    const r = await rpc('eth_getTransactionReceipt', [hash]);
    if (r) return r;
    await new Promise((s) => setTimeout(s, 1500));
  }
  throw new Error('no receipt after 3 minutes');
}

type Step = 'idle' | 'connect' | 'faucet' | 'approve' | 'mint' | 'tapeout' | 'sign' | 'register' | 'done';

export interface Review { game: string; base: string; changes: { label: string; from: number; to: number }[]; tested: string | null }

export function PublishPanel({ p, name, review }: { p: Personality; name: string; review: Review }) {
  const { user, token, ask } = useAccount();
  const toast = useToast();
  const [step, setStep] = useState<Step>('idle');
  const [err, setErr] = useState('');
  const [addr, setAddr] = useState<string | null>(null);
  const [bal, setBal] = useState<{ okb: bigint; bem: bigint; nand: bigint } | null>(null);
  const [faucet, setFaucet] = useState<number | null | 'unknown'>(null);
  const [done, setDone] = useState<{ id: number; tx: string } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const c = compileScorer(p.scorer);

  useEffect(() => {
    api<{ available: number }>('/api/studio/faucet').then((f) => setFaucet(f.available)).catch(() => setFaucet('unknown'));
  }, []);

  async function refresh(a: string) {
    const [okb, bem, nand] = await Promise.all([
      rpc('eth_getBalance', [a, 'latest']).then(BigInt),
      call(BEM, '0x70a08231' + pad(a)).then(BigInt),
      call(KAVREN_PROCESSOR.transistors, '0x00fdd58e' + pad(a) + pad('0')).then(BigInt),
    ]);
    setBal({ okb, bem, nand });
    return { okb, bem, nand };
  }

  async function publish() {
    if (!user || !token) return ask();
    setErr('');
    try {
      setStep('connect');
      const { provider, address } = await connectXLayer();
      setAddr(address);
      const send = async (tx: Record<string, string>) => {
        const h = await provider.request({ method: 'eth_sendTransaction', params: [{ from: address, ...tx }] });
        const r = await receipt(h);
        if (r.status !== '0x1') throw new Error('transaction reverted');
        return r;
      };
      let b = await refresh(address);
      if (b.okb < TAPEOUT_FEE + 30_000_000_000_000n) throw new Error(`You need about 0.0014 OKB on X Layer for the tapeout fee and gas (you have ${(Number(b.okb) / 1e18).toFixed(5)}).`);
      if (b.nand < BigInt(c.gates)) {
        if (typeof faucet === 'number' && faucet >= c.gates) {
          setStep('faucet');
          await api('/api/studio/faucet', { method: 'POST', token, body: JSON.stringify({ address, amount: c.gates }) });
        } else {
          const fee = 1_000_000n; // TapeOut protocol fee per mint call, 0.01 BEM (mint price on the Kavren processor is 0)
          if (b.bem < fee) throw new Error('The free transistor faucet is empty, and minting your own needs 0.01 BEM on X Layer.');
          setStep('approve');
          await send({ to: BEM, data: encodeFunctionData({ abi, functionName: 'approve', args: [KAVREN_PROCESSOR.transistors, fee] }) });
          setStep('mint');
          await send({ to: KAVREN_PROCESSOR.transistors, data: encodeFunctionData({ abi, functionName: 'mint', args: [0n, BigInt(c.gates)] }) });
        }
        for (let i = 0; i < 20 && b.nand < BigInt(c.gates); i++) {
          await new Promise((s) => setTimeout(s, 1500));
          b = await refresh(address);
        }
        if (b.nand < BigInt(c.gates)) throw new Error('Transistors have not arrived yet. Try again in a minute.');
      }
      setStep('tapeout');
      const r = await send({
        to: KAVREN_PROCESSOR.circuits,
        data: encodeFunctionData({ abi, functionName: 'tapeout', args: [bytesToHex(c.netlist), c.nIn, c.nOut] }),
        value: '0x' + TAPEOUT_FEE.toString(16),
      });
      // TapedOut(uint256 indexed circuitId, address indexed author, uint32, uint32)
      const log = r.logs.find((l: any) => l.address.toLowerCase() === KAVREN_PROCESSOR.circuits && l.topics[0] === TAPED_OUT_TOPIC && BigInt(l.topics[2]) === BigInt(address));
      if (!log) throw new Error('Tapeout confirmed but the circuit id was not found in the receipt.');
      const id = Number(BigInt(log.topics[1]));
      // List it: the owner signs exactly what is being listed (same text the server checks).
      setStep('sign');
      const clean = name.normalize('NFKC').replace(/\s+/g, ' ').trim();
      const message = `Kavren: list circuit #${id} as "${clean}" for ${p.game}, weights ${p.scorer.weights.join(',')}`;
      const signature = await provider.request({ method: 'personal_sign', params: [toHex(message), address] });
      setStep('register');
      await api('/api/circuits', { method: 'POST', token, body: JSON.stringify({ id, game: p.game, name: clean, weights: p.scorer.weights, tx: r.transactionHash, signature }) });
      setDone({ id, tx: r.transactionHash });
      toast({ tone: 'success', text: `Circuit #${id} is live on X Layer.`, href: `${EXPLORER}/tx/${r.transactionHash}`, linkText: 'Transaction' });
      setStep('done');
      await refresh(address);
    } catch (e: any) {
      setErr(e?.code === 4001 ? 'Cancelled in your wallet.' : e.message);
      toast({ tone: 'error', text: e?.code === 4001 ? 'Cancelled in your wallet.' : 'Publishing stopped. Details are in the publish panel.' });
      setStep('idle');
    }
  }

  const label: Record<Step, string> = {
    idle: 'Publish to X Layer', connect: 'Connecting wallet…', faucet: 'Sending you free transistors…', approve: 'Approve 0.01 BEM in your wallet…',
    mint: 'Minting transistors…', tapeout: 'Confirm the tapeout in your wallet…', sign: 'Sign the listing in your wallet…', register: 'Adding it to the gallery…', done: 'Published',
  };

  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5" aria-label="Publish">
      <p className="eyebrow">5 · Review and publish</p>
      <ul className="mt-3 space-y-1.5 text-sm text-bone-2">
        <li>• Taped out on the Kavren processor as <span className="text-bone">{c.gates} NAND gates</span>; the circuit NFT is yours.</li>
        <li>• TapeOut’s fee: <span className="text-bone">0.0013 OKB</span> plus a little gas, paid from your wallet.</li>
        <li>• Transistors: {faucet === null ? 'checking the free faucet' : faucet === 'unknown' ? <>{c.gates} needed. The free faucet could not be checked; minting your own costs <span className="text-bone">0.01 BEM</span></> : faucet >= c.gates ? <span className="text-win">free from the Kavren faucet</span> : <>mint your own for <span className="text-bone">0.01 BEM</span> (the free faucet is empty)</>}.</li>
        <li>• Once published, anyone can pick it as an opponent, scored by its circuit on X Layer.</li>
      </ul>
      {done ? (
        <div className="mt-4 rounded-xl border border-felt-light/60 bg-felt-deep p-4">
          <p className="font-semibold text-win">Circuit #{done.id} is yours.</p>
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            <a className="text-brass underline underline-offset-4" href={`${EXPLORER}/tx/${done.tx}`} target="_blank" rel="noopener noreferrer">Tapeout transaction ↗</a>
            <a className="text-brass underline underline-offset-4" href={`/play/${p.game}?opponent=community:${done.id}`}>Play against it</a>
            <a className="text-brass underline underline-offset-4" href="/circuits">See the gallery</a>
          </div>
        </div>
      ) : reviewing || step !== 'idle' ? (
        <div className="mt-4 rounded-xl border border-line-strong bg-raised/50 p-4">
          <p className="text-sm font-semibold">Check before it goes on chain</p>
          <p className="mt-1 text-xs text-muted">A tapeout cannot be edited or deleted afterwards.</p>
          <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">Name</dt><dd className="font-semibold">{name.trim()}</dd>
            <dt className="text-muted">Game</dt><dd>{review.game}</dd>
            <dt className="text-muted">Based on</dt><dd>{review.base}</dd>
            <dt className="text-muted">Changes</dt>
            <dd>
              {review.changes.length === 0 ? (
                <span className="text-ember">None: this would publish a copy of {review.base}.</span>
              ) : (
                <ul className="space-y-0.5 font-mono text-xs">
                  {review.changes.map((c) => (
                    <li key={c.label}><span className="text-bone-2">{c.label}</span> {c.from} → <span className={c.to > c.from ? 'text-win' : 'text-ember'}>{c.to}</span></li>
                  ))}
                </ul>
              )}
            </dd>
            <dt className="text-muted">Tested</dt><dd>{review.tested ?? <span className="text-ember">Not yet. Run the test above first if you want to know how it plays.</span>}</dd>
            <dt className="text-muted">Size</dt><dd>{c.gates} NAND gates</dd>
            <dt className="text-muted">Cost</dt><dd>0.0013 OKB + gas{faucet !== null && (faucet === 'unknown' || faucet < c.gates) ? ' + 0.01 BEM' : ''}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={publish} disabled={step !== 'idle' || name.trim().length < 2} className="rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink disabled:opacity-60">
              {step === 'idle' ? (user ? 'Confirm and publish' : 'Pick a name to publish') : label[step]}
            </button>
            {step === 'idle' && <button type="button" onClick={() => setReviewing(false)} className="rounded-full border border-line-strong px-4 py-2.5 text-sm hover:border-bone-2">Keep editing</button>}
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setReviewing(true)} disabled={name.trim().length < 2} className="mt-4 rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink disabled:opacity-50">
          {name.trim().length < 2 ? 'Name it first' : 'Review and publish'}
        </button>
      )}
      {bal && addr && (
        <p className="mt-3 font-mono text-[11px] text-muted">
          {addr.slice(0, 6)}…{addr.slice(-4)} · {(Number(bal.okb) / 1e18).toFixed(5)} OKB · {(Number(bal.bem) / 1e8).toFixed(4)} BEM · {bal.nand.toString()} NAND
        </p>
      )}
      {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
    </section>
  );
}

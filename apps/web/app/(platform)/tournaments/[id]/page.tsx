'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ErrorState, Loading } from '@/components/ui';
import { withLiveStatus } from '@/lib/tournament';
import { Avatar, useAccount } from '@/components/account';
import { connectXLayer, signTypedData } from '@/lib/wallet';
import { useToast } from '@/components/toast';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

interface Match { round: number; index: number; a: string | null; b: string | null; winner: string | null; bye: boolean; room: string | null; reason: string | null; recordHash: string | null; tx: string | null }
interface T {
  id: number; game: string; name: string; max_players: number; registration_ends: string; status: string;
  create_tx: string; start_tx: string | null; bracket: Match[][] | null; contract: string; seed: string | null;
  chain: { status: string; players: number; champion: string; bracketCommit: string; bracketSeed: string };
  players: { address: string; tx: string; user_id: string; name: string; avatar: string }[];
}

export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, token, ask } = useAccount();
  const toast = useToast();
  const [t, setT] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const [step, setStep] = useState<'' | 'wallet' | 'sign' | 'relay'>('');
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(() => api<T>(`/api/tournaments/${id}`).then((x) => setT(withLiveStatus(x))).catch((e) => setErr(e.message)), [id]);
  useEffect(() => {
    load();
    const i = setInterval(load, 5000);
    return () => clearInterval(i);
  }, [load]);

  async function register() {
    if (!user || !token) return ask();
    setErr('');
    try {
      setStep('wallet');
      const { provider, address } = await connectXLayer();
      const { deadline, typedData } = await api<{ deadline: number; typedData: any }>(`/api/tournaments/${id}/typed-data?address=${address}`, { token });
      setStep('sign');
      const signature = await signTypedData(provider, address, typedData);
      setStep('relay');
      const r = await api<{ tx: string }>(`/api/tournaments/${id}/register`, { method: 'POST', token, body: JSON.stringify({ address, deadline, signature }) });
      setDone(r.tx);
      toast({ tone: 'success', text: 'You are entered. Your entry is recorded on X Layer.', href: `${EXPLORER}/tx/${r.tx}`, linkText: 'Transaction' });
      await load();
    } catch (e: any) {
      setErr(e?.code === 4001 ? 'Signature cancelled.' : e.message);
    } finally {
      setStep('');
    }
  }

  if (!t) return <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">{err ? <ErrorState onRetry={() => { setErr(''); load(); }}>{err}</ErrorState> : <Loading label="Loading the tournament" lines={4} />}</section>;

  const nameOf = (addr: string | null) => (addr ? t.players.find((p) => p.address === addr)?.name ?? short(addr) : null);
  const mine = user ? t.players.find((p) => p.user_id === user.id) : undefined;
  const myLive = mine && t.bracket?.flat().find((m) => m.room && !m.winner && (m.a === mine.address || m.b === mine.address));
  const champion = t.chain.status === 'finished' ? t.chain.champion.toLowerCase() : null;

  return (
    <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <Link href="/tournaments" className="text-sm text-muted hover:text-bone">← All tournaments</Link>
      <p className="eyebrow mt-6">{GAME_NAME[t.game]} · single elimination · #{t.id} on X Layer</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">{t.name}</h1>

      {champion && (
        <div className="mt-6 rounded-[var(--radius-card)] border border-brass/50 bg-brass/10 p-5">
          <p className="eyebrow">Champion</p>
          <p className="display mt-1 text-3xl text-brass">{nameOf(champion)}</p>
          <p className="mt-1 font-mono text-xs text-muted">recorded on X Layer · {short(champion)}</p>
        </div>
      )}

      {myLive && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-felt-light/60 bg-felt-deep p-5">
          <p className="font-semibold">Your round {myLive.round} match is ready.</p>
          <Link href={`/room/${myLive.room}`} className="rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink">Enter the room</Link>
        </div>
      )}

      <div className="mt-8 grid gap-6 md:grid-cols-[1fr_1fr]">
        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="eyebrow">Entry</p>
          <p className="mt-2 text-sm text-bone-2">{t.chain.players}/{t.max_players} players · {t.status === 'open' ? `closes ${new Date(t.registration_ends).toLocaleString()}` : t.status === 'closed' ? `registration closed ${new Date(t.registration_ends).toLocaleString()}` : t.status}</p>
          {t.status === 'open' && !mine && (
            <>
              <p className="mt-3 text-sm text-bone-2">Entering links your Kavren name to a wallet with one signature. Kavren pays the gas; there is no fee.</p>
              <button type="button" onClick={register} disabled={!!step} className="mt-4 rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink disabled:opacity-50">
                {step === 'wallet' ? 'Connecting wallet…' : step === 'sign' ? 'Check your wallet to sign…' : step === 'relay' ? 'Recording on X Layer…' : user ? 'Enter with wallet' : 'Pick a name to enter'}
              </button>
            </>
          )}
          {mine && <p className="mt-3 text-sm text-win">You’re in, with wallet {short(mine.address)}.</p>}
          {done && <a className="mt-2 block font-mono text-xs text-brass underline underline-offset-4" href={`${EXPLORER}/tx/${done}`} target="_blank" rel="noopener noreferrer">registration tx ↗</a>}
          {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
        </div>

        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="eyebrow">Verify it</p>
          <ul className="mt-2 space-y-1.5 font-mono text-[11px] leading-relaxed text-bone-2">
            <li>Contract <a className="underline underline-offset-4 hover:text-brass" href={`${EXPLORER}/address/${t.contract}`} target="_blank" rel="noopener noreferrer">{short(t.contract)} ↗</a></li>
            <li>Created <a className="underline underline-offset-4 hover:text-brass" href={`${EXPLORER}/tx/${t.create_tx}`} target="_blank" rel="noopener noreferrer">{short(t.create_tx)} ↗</a></li>
            <li className="break-all">Bracket seed commitment {t.chain.bracketCommit}</li>
            <li className="break-all">{t.seed ? <>Revealed seed {t.seed}</> : 'Seed is revealed when the bracket starts.'}</li>
            {t.start_tx && <li>Started <a className="underline underline-offset-4 hover:text-brass" href={`${EXPLORER}/tx/${t.start_tx}`} target="_blank" rel="noopener noreferrer">{short(t.start_tx)} ↗</a></li>}
          </ul>
          <p className="mt-3 text-xs text-muted">Bracket order = Fisher–Yates over the on-chain roster using keccak256(seed:i). Each result links to the exact match record whose keccak256 is on chain.</p>
        </div>
      </div>

      <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <p className="eyebrow">Players</p>
        {t.players.length === 0 && <p className="mt-3 text-sm text-muted">No entries yet.</p>}
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {t.players.map((p) => (
            <li key={p.address} className="flex items-center gap-3 text-sm">
              <Avatar user={p} />
              <Link href={`/players/${p.user_id}`} className="flex-1 truncate hover:text-brass">{p.name}</Link>
              <a className="font-mono text-[11px] text-muted underline underline-offset-4 hover:text-brass" href={`${EXPLORER}/tx/${p.tx}`} target="_blank" rel="noopener noreferrer">{short(p.address)}</a>
            </li>
          ))}
        </ul>
      </div>

      {t.bracket && (
        <div className="mt-6 overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="eyebrow">Bracket</p>
          <div className="mt-4 flex gap-6">
            {t.bracket.map((round, r) => (
              <div key={r} className="min-w-[14rem] flex-1">
                <p className="mb-3 text-xs font-semibold text-muted">{r === t.bracket!.length - 1 ? 'Final' : r === t.bracket!.length - 2 ? 'Semi-finals' : `Round ${r + 1}`}</p>
                <ul className="flex flex-col justify-around gap-3">
                  {round.map((m) => (
                    <li key={m.index} className="rounded-xl border border-line bg-raised p-3 text-sm">
                      {[m.a, m.b].map((side, k) => (
                        <p key={k} className={`flex justify-between gap-2 ${m.winner && side === m.winner ? 'font-semibold text-bone' : m.winner ? 'text-muted line-through decoration-line-strong' : 'text-bone-2'}`}>
                          <span className="truncate">{side ? nameOf(side) : m.bye && k === 1 ? 'bye' : '—'}</span>
                          {m.winner && side === m.winner && <span className="text-win">✓</span>}
                        </p>
                      ))}
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-muted">
                        {m.room && !m.winner && <Link className="text-brass underline underline-offset-2" href={`/room/${m.room}`}>{mine && (m.a === mine.address || m.b === mine.address) ? 'play' : 'watch'}</Link>}
                        {m.reason && <span>{m.reason}</span>}
                        {m.tx && <a className="underline underline-offset-2 hover:text-brass" href={`${EXPLORER}/tx/${m.tx}`} target="_blank" rel="noopener noreferrer">result tx ↗</a>}
                        {m.recordHash && <a className="underline underline-offset-2 hover:text-brass" href={`${process.env.NEXT_PUBLIC_GAME_SERVER ?? 'http://localhost:3241'}/api/tournaments/${t.id}/records/${m.round}/${m.index}`} target="_blank" rel="noopener noreferrer">record</a>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

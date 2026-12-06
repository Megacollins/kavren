'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { connectXLayer, signTypedData } from '@/lib/wallet';
import { EXPLORER, GAME_LABEL, leagueStatus, playHref, short, type CircuitStat, type LeagueRow } from '@/lib/league';
import { useToast } from '@/components/toast';
import { Button, EmptyState, ErrorState, LinkButton, Loading, Panel, Pill } from '@/components/ui';

type L = LeagueRow & { contract: string };

const Tx = ({ hash, children }: { hash: string | null; children: React.ReactNode }) =>
  hash ? <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-brass">{children} {short(hash)} ↗</a> : null;

export default function LeagueDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [l, setL] = useState<L | null>(null);
  const [err, setErr] = useState<'' | 'missing' | 'down'>('');
  const load = useCallback(() => {
    api<L>(`/api/leagues/${encodeURIComponent(id)}`).then((x) => { setL(x); setErr(''); }).catch((e) => setErr(e.status === 404 ? 'missing' : 'down'));
  }, [id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 12_000);
    return () => clearInterval(t);
  }, [load]);

  if (err === 'missing')
    return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><h1 className="sr-only">No such league</h1><Panel><EmptyState title="No such league" action={<LinkButton href="/league" variant="primary">All leagues</LinkButton>} /></Panel></section>;
  if (!l)
    return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">{err ? <ErrorState onRetry={load}>Could not reach the game server.</ErrorState> : <Loading label="Loading the league" lines={5} />}</section>;

  const champ = l.champion !== null ? l.entries.find((e) => e.circuit === l.champion) : null;
  const level = l.standings.filter((x) => x.circuit !== l.champion && x.points === l.standings[0].points);
  const name = (c: number) => l.entries.find((e) => e.circuit === c)?.name ?? `#${c}`;
  const open = l.status === 'open' && Date.parse(l.entries_close) > Date.now();
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/league" className="text-sm text-muted hover:text-bone">← Circuit League</Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Season {l.season} · league #{l.id} on X Layer</p>
          <h1 className="display mt-2 text-[2.2rem] sm:text-[3rem]">{GAME_LABEL[l.game]} League</h1>
        </div>
        <Pill tone={open ? 'live' : l.status === 'running' ? 'warn' : 'neutral'}>{leagueStatus(l)}</Pill>
      </div>

      {champ && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-brass/50 bg-brass/10 p-5">
          <div>
            <p className="eyebrow">Champion</p>
            <p className="display mt-1 text-2xl"><Link href={`/circuits/${champ.circuit}`} className="hover:text-brass">{champ.name} #{champ.circuit}</Link></p>
            {level.length > 0 && <p className="mt-1 text-sm text-bone-2">Level on points with {level.map((x) => `${x.name} #${x.circuit}`).join(' and ')}; placed first by the tiebreak below.</p>}
            <p className="mt-1 font-mono text-xs text-muted"><Tx hash={l.tx.finish}>Crowned in</Tx></p>
          </div>
          <LinkButton href={playHref(l.game, champ.circuit, champ.house)} variant="primary" size="lg">Beat the champion</LinkButton>
        </div>
      )}
      {open && <Enter l={l} onDone={load} />}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Panel title="Standings">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left font-mono text-[11px] text-muted">
                  <tr><th className="py-1.5 font-normal">Circuit</th><th className="px-2 text-right font-normal">P</th><th className="px-2 text-right font-normal">W</th><th className="px-2 text-right font-normal">D</th><th className="px-2 text-right font-normal">L</th><th className="pl-2 text-right font-normal">Pts</th></tr>
                </thead>
                <tbody>
                  {l.standings.map((s, i) => (
                    <tr key={s.circuit} className="border-t border-line">
                      <td className="py-2"><span className="mr-2 font-mono text-xs text-muted">{i + 1}</span><Link href={`/circuits/${s.circuit}`} className="hover:text-brass">{s.name} <span className="text-muted">#{s.circuit}</span></Link></td>
                      {[s.played, s.wins, s.draws, s.losses].map((n, k) => <td key={k} className="px-2 text-right font-mono text-bone-2">{n}</td>)}
                      <td className="pl-2 text-right font-mono font-semibold">{s.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">Win 3, draw 1. Level on points: more wins, then the games between them, then earlier entry.</p>
          </Panel>

          <Panel title="Games">
            {l.matches.length === 0 && <p className="text-sm text-muted">Games are drawn when entries close: every pair meets twice, swapping who starts.</p>}
            <ul className="divide-y divide-line">
              {l.matches.map((m) => {
                const [x, y] = m.circuits;
                const won = m.winners?.length ? m.circuits[m.winners[0]] : null;
                const side = (c: number) => <span className={won === c ? 'font-semibold text-bone' : 'text-bone-2'}>{name(c)} <span className="text-muted">#{c}</span></span>;
                return (
                  <li key={m.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span>{side(x)} <span className="text-muted">vs</span> {side(y)}</span>
                      {m.status === 'done'
                        ? <Link href={`/replay/${m.id}`} className="text-xs font-semibold text-brass hover:text-brass-bright">Replay →</Link>
                        : <Pill tone={m.status === 'playing' ? 'warn' : 'neutral'}>{m.status === 'playing' ? 'playing' : m.error ? 'retrying' : 'waiting'}</Pill>}
                    </div>
                    {m.status === 'done' && (
                      <p className="mt-1 text-xs text-muted">
                        {won === null ? 'Draw' : `${name(won)} won`} · {m.reason} · {m.decisions} decisions on X Layer
                        {l.tx.record && <> · <Tx hash={l.tx.record}>recorded in</Tx></>}
                      </p>
                    )}
                    {m.status !== 'done' && m.error && <p className="mt-1 text-xs text-muted">Last try stopped: {m.error}. League games are only played when X Layer answers.</p>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-6">
          <Panel title="Entrants">
            <ul className="space-y-2 text-sm">
              {l.entries.map((e) => (
                <li key={e.circuit} className="flex items-baseline justify-between gap-2">
                  <Link href={`/circuits/${e.circuit}`} className="truncate hover:text-brass">{e.name} <span className="text-muted">#{e.circuit} · {e.author ?? short(e.owner)}</span></Link>
                  <a href={`${EXPLORER}/tx/${e.tx}`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-muted hover:text-brass">entry ↗</a>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Verify it">
            <ul className="space-y-1.5 font-mono text-[11px] text-bone-2">
              <li><a href={`${EXPLORER}/address/${l.contract}`} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-brass">Contract {short(l.contract)} ↗</a></li>
              <li><Tx hash={l.tx.create}>Created</Tx></li>
              <li><Tx hash={l.tx.start}>Started</Tx></li>
              <li><Tx hash={l.tx.record}>Results</Tx></li>
              <li><Tx hash={l.tx.finish}>Champion</Tx></li>
              <li className="break-all text-muted">Seed commitment {l.seed_commit}</li>
              {l.seed && <li className="break-all text-muted">Seed {l.seed}</li>}
            </ul>
            <p className="mt-3 text-xs text-muted">The seed was committed before entries opened and revealed at the start. Each game&apos;s full record hashes to the replay hash stored with its result, and the contract adds up the points itself.</p>
          </Panel>
        </aside>
      </div>
    </section>
  );
}

/** Enter a community circuit: pick one of this game's circuits, sign once, the server pays the gas. */
function Enter({ l, onDone }: { l: L; onDone: () => void }) {
  const toast = useToast();
  const [mine, setMine] = useState<CircuitStat[] | null>(null);
  const [pick, setPick] = useState(0);
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api<CircuitStat[]>('/api/circuits/stats').then((c) => setMine(c.filter((x) => !x.house && x.game === l.game))).catch(() => setMine([]));
  }, [l.game]);
  const free = (mine ?? []).filter((c) => !l.entries.some((e) => e.circuit === c.id));
  const chosen = free.find((c) => c.id === pick) ?? free[0];

  async function enter() {
    setErr('');
    try {
      setStep('Connecting wallet…');
      const { provider, address } = await connectXLayer();
      if (chosen.owner && chosen.owner.toLowerCase() !== address.toLowerCase()) throw new Error(`${chosen.name} belongs to ${short(chosen.owner)}. Connect that wallet to enter it.`);
      const { deadline, typedData } = await api<{ deadline: number; typedData: any }>(`/api/leagues/${l.id}/typed-data?circuit=${chosen.id}`);
      setStep('Check your wallet to sign…');
      const signature = await signTypedData(provider, address, typedData);
      setStep('Recording on X Layer…');
      const r = await api<{ tx: string }>(`/api/leagues/${l.id}/enter`, { method: 'POST', body: JSON.stringify({ circuit: chosen.id, deadline, signature }), timeoutMs: 60_000 });
      toast({ tone: 'success', text: `${chosen.name} is in the league.`, href: `${EXPLORER}/tx/${r.tx}`, linkText: 'Transaction' });
      onDone();
    } catch (e: any) {
      setErr(e?.code === 4001 ? 'Signature cancelled.' : e.message);
    } finally {
      setStep('');
    }
  }

  return (
    <Panel title="Enter your circuit" className="mt-6">
      <p className="text-sm text-bone-2">Entries close {new Date(l.entries_close).toLocaleString()}. One wallet signature enters a circuit you own; there is no fee and Kavren pays the gas.</p>
      {mine === null && <div className="mt-3"><Loading lines={1} label="Loading circuits" /></div>}
      {mine && free.length === 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>{mine.length ? 'Every published community circuit for this game is already in.' : `No community ${GAME_LABEL[l.game]} circuits are published yet. Yours could be the first.`}</span>
          <LinkButton href={`/studio?game=${l.game}`} variant="primary" size="sm">Build one in Studio</LinkButton>
        </div>
      )}
      {chosen && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select value={chosen.id} onChange={(e) => setPick(Number(e.target.value))} aria-label="Circuit to enter" className="min-w-0 max-w-full rounded-full border border-line bg-raised px-3 py-2 text-sm text-bone focus:border-brass">
            {free.map((c) => <option key={c.id} value={c.id}>{c.name} #{c.id}{c.author ? ` by ${c.author}` : ''}</option>)}
          </select>
          <Button variant="primary" busy={!!step} disabled={!!step} onClick={enter}>{step || 'Enter with wallet'}</Button>
        </div>
      )}
      {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
    </Panel>
  );
}

'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { EXPLORER, GAME_LABEL, playHref, short, type CircuitStat } from '@/lib/league';
import { EmptyState, ErrorState, LinkButton, Loading, Panel, Pill } from '@/components/ui';

interface History extends CircuitStat {
  matches: { id: string; league: number; season: number; opponent: number; opponent_name: string; result: 'win' | 'loss' | 'draw'; reason: string; played_at: string; record_tx: string | null }[];
  decisions: { ply: number; options: number; top: { label: string; score: number }[]; chosen: string; match: string }[];
  entries: { league_id: number; tx: string; season: number; status: string; champion: number | null }[];
}

const RESULT = { win: ['Won', 'text-win'], loss: ['Lost', 'text-ember'], draw: ['Draw', 'text-bone-2'] } as const;
const ext = 'underline decoration-line-strong underline-offset-4 hover:text-brass';

export default function CircuitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [c, setC] = useState<History | null>(null);
  const [err, setErr] = useState<'' | 'missing' | 'down'>('');
  const load = useCallback(() => {
    setErr('');
    api<History>(`/api/circuits/${encodeURIComponent(id)}`).then(setC).catch((e) => setErr(e.status === 404 ? 'missing' : 'down'));
  }, [id]);
  useEffect(load, [load]);

  if (err === 'missing')
    return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><h1 className="sr-only">No such circuit</h1><Panel><EmptyState title="No such circuit" action={<LinkButton href="/circuits" variant="primary">Circuit Gallery</LinkButton>}>It is not listed on Kavren.</EmptyState></Panel></section>;
  if (!c)
    return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">{err ? <ErrorState onRetry={load}>Could not reach the game server.</ErrorState> : <Loading label="Loading the circuit" lines={5} />}</section>;

  const g = c.league;
  const numbers: [string, string][] = [
    ['League games', String(g.played)],
    ['League win rate', g.played ? `${Math.round((g.wins / g.played) * 100)}%` : '–'],
    ['League titles', String(g.titles)],
    ['Played by people', String(c.plays)],
  ];
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/circuits" className="text-sm text-muted hover:text-bone">← Circuit Gallery</Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">{GAME_LABEL[c.game]} circuit · #{c.id} on X Layer</p>
          <h1 className="display mt-2 break-words text-[2.2rem] sm:text-[3rem]">{c.name}</h1>
          <p className="mt-2 text-sm text-bone-2">
            By {c.author ?? 'a player'}
            {c.owner && <> · owned by <a className={`font-mono text-xs ${ext}`} href={`${EXPLORER}/address/${c.owner}`} target="_blank" rel="noopener noreferrer">{short(c.owner)} ↗</a></>}
            {c.tx && <> · <a className={`font-mono text-xs ${ext}`} href={`${EXPLORER}/tx/${c.tx}`} target="_blank" rel="noopener noreferrer">taped out in {short(c.tx)} ↗</a></>}
          </p>
        </div>
        <LinkButton href={playHref(c.game, c.id, c.house)} variant="primary" size="lg">Play {c.name}</LinkButton>
      </div>

      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {numbers.map(([k, v]) => (
          <div key={k} className="rounded-[var(--radius-card)] border border-line bg-surface p-4"><dt className="text-xs text-muted">{k}</dt><dd className="display mt-1 text-2xl">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
        <Panel title="Recent decisions">
          {c.decisions.length === 0 && <p className="text-sm text-muted">Decisions appear here once this circuit has played a league game.</p>}
          <ul className="divide-y divide-line">
            {c.decisions.map((d) => (
              <li key={`${d.match}-${d.ply}`} className="py-3 first:pt-0">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0">Chose <span className="font-semibold text-brass">{d.chosen}</span> <span className="text-muted">from {d.options} options</span></span>
                  <Link href={`/replay/${d.match}?at=${d.ply + 1}`} className="shrink-0 text-xs font-semibold text-brass hover:text-brass-bright">Position and verify →</Link>
                </div>
                <p className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px] text-muted">
                  {d.top.map((t, i) => <span key={i} className={`rounded border px-1.5 py-0.5 ${t.label === d.chosen ? 'border-brass/60 text-bone' : 'border-line'}`}>{t.label} {t.score}</span>)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="min-w-0 space-y-6">
          <Panel title="League games">
            {c.matches.length === 0 && <p className="text-sm text-muted">No league games yet. <Link href="/league" className="text-brass">See the Circuit League →</Link></p>}
            <ul className="divide-y divide-line">
              {c.matches.map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 text-sm">
                  <span><span className={`font-semibold ${RESULT[m.result][1]}`}>{RESULT[m.result][0]}</span> vs <Link href={`/circuits/${m.opponent}`} className={ext}>{m.opponent_name} #{m.opponent}</Link> <span className="text-muted">· {m.reason}</span></span>
                  <span className="flex gap-3 text-xs">
                    {m.record_tx && <a href={`${EXPLORER}/tx/${m.record_tx}`} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-brass">result tx ↗</a>}
                    <Link href={`/replay/${m.id}`} className="font-semibold text-brass hover:text-brass-bright">Replay →</Link>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          {c.entries.length > 0 && (
            <Panel title="Leagues entered">
              <ul className="space-y-2 text-sm">
                {c.entries.map((e) => (
                  <li key={e.league_id} className="flex items-center justify-between gap-3">
                    <Link href={`/league/${e.league_id}`} className="hover:text-brass">Season {e.season} {e.champion === c.id && <Pill tone="warn" className="ml-1">champion</Pill>}</Link>
                    <a href={`${EXPLORER}/tx/${e.tx}`} target="_blank" rel="noopener noreferrer" className="text-xs text-muted hover:text-brass">entry tx ↗</a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-xs text-muted">League games are played by the Kavren server with every decision scored on X Layer. &ldquo;Played by people&rdquo; counts finished games reported by the game page.</p>
        </div>
      </div>
    </section>
  );
}

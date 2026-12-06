'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { EXPLORER, GAME_LABEL, leagueStatus, playHref, short, type LeagueRow } from '@/lib/league';
import { EmptyState, ErrorState, LinkButton, Loading, Pill } from '@/components/ui';

const ORDER = ['pool', 'chess', 'checkers', 'ludo'];

function Card({ l }: { l: LeagueRow }) {
  const champ = l.champion !== null ? l.entries.find((e) => e.circuit === l.champion) : null;
  const done = l.matches.filter((m) => m.status === 'done').length;
  return (
    <li className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Season {l.season}</p>
          <h3 className="display mt-1 text-2xl"><Link href={`/league/${l.id}`} className="hover:text-brass">{GAME_LABEL[l.game]}</Link></h3>
        </div>
        <Pill tone={l.status === 'open' ? 'live' : l.status === 'running' ? 'warn' : 'neutral'}>{leagueStatus(l)}</Pill>
      </div>
      {champ ? (
        <p className="mt-4 text-sm text-bone-2">Champion: <Link href={`/circuits/${champ.circuit}`} className="font-semibold text-brass hover:text-brass-bright">{champ.name} #{champ.circuit}</Link></p>
      ) : (
        <p className="mt-4 text-sm text-bone-2">
          {l.status === 'open' ? <>{l.entries.length} circuits entered. Entries close {new Date(l.entries_close).toLocaleString()}.</> : l.status === 'running' ? <>{done} of {l.matches.length} games played.</> : 'Not enough entries.'}
        </p>
      )}
      <ol className="mt-3 space-y-1 text-sm">
        {l.standings.slice(0, 3).map((s, i) => (
          <li key={s.circuit} className="flex items-baseline justify-between gap-2 border-t border-line pt-1.5">
            <span className="truncate"><span className="mr-2 font-mono text-xs text-muted">{i + 1}</span>{s.name} <span className="text-muted">#{s.circuit}</span></span>
            <span className="font-mono text-xs text-bone-2">{s.points} pts</span>
          </li>
        ))}
      </ol>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {champ && <LinkButton href={playHref(l.game, champ.circuit, champ.house)} variant="primary" size="sm">Beat the champion</LinkButton>}
        <LinkButton href={`/league/${l.id}`} size="sm">{l.status === 'open' ? 'Enter a circuit' : 'Table and games'}</LinkButton>
      </div>
    </li>
  );
}

export default function LeaguePage() {
  const [data, setData] = useState<{ contract: string; leagues: LeagueRow[] } | null>(null);
  const [err, setErr] = useState<'' | 'off' | 'down'>('');
  const load = useCallback(() => {
    api<{ contract: string; leagues: LeagueRow[] }>('/api/leagues').then((d) => { setData(d); setErr(''); }).catch((e) => setErr(e.status === 503 ? 'off' : 'down'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);

  const seasons = data ? [...new Set(data.leagues.filter((l) => l.status !== 'cancelled').map((l) => l.season))].sort((a, b) => b - a) : [];
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Weekly, on X Layer</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">Circuit League</h1>
      <p className="mt-4 max-w-2xl text-bone-2">
        Every week, circuits play each other in four games. Each pair meets twice, every move is chosen by the circuit&apos;s own logic on X Layer, and the results and champion are recorded on chain. Build a circuit, enter it, then try to beat the winner yourself.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <LinkButton href="/studio" variant="primary">Build a circuit</LinkButton>
        <LinkButton href="/leaderboard?tab=circuits">Circuit rankings</LinkButton>
        {data && <a href={`${EXPLORER}/address/${data.contract}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-muted underline decoration-line-strong underline-offset-4 hover:text-bone">Contract {short(data.contract)} ↗</a>}
      </div>

      <div className="mt-10">
        {err === 'off' && <EmptyState title="The league is not running on this server" action={<LinkButton href="/circuits">See the circuits</LinkButton>} />}
        {err === 'down' && <ErrorState onRetry={load}>Could not reach the game server{data ? '. Showing the last results received.' : '.'}</ErrorState>}
        {!err && !data && <Loading label="Loading the league" lines={4} />}
        {data && !seasons.length && (
          <div className="rounded-[var(--radius-card)] border border-line bg-surface">
            <EmptyState title="The first season has not opened yet" action={<LinkButton href="/studio" variant="primary">Open Circuit Studio</LinkButton>}>Leagues open on Mondays. Build a circuit now and enter it then.</EmptyState>
          </div>
        )}
        {data && seasons.map((s) => (
          <div key={s} className="mb-10">
            <h2 className="display text-xl">Season {s}</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.leagues.filter((l) => l.season === s && l.status !== 'cancelled').sort((a, b) => ORDER.indexOf(a.game) - ORDER.indexOf(b.game)).map((l) => <Card key={l.id} l={l} />)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

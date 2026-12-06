'use client';

// The current Circuit League at a glance, from live server data. Renders nothing when there is no league to show.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { GAME_LABEL, leagueStatus, playHref, type LeagueRow } from '@/lib/league';

const ORDER = ['pool', 'chess', 'checkers', 'ludo'];

export function LeagueTeaser({ compact = false }: { compact?: boolean }) {
  const [rows, setRows] = useState<LeagueRow[]>([]);
  useEffect(() => {
    api<{ leagues: LeagueRow[] }>('/api/leagues').then((d) => setRows(d.leagues)).catch(() => {});
  }, []);
  // Per game: the newest finished league (it has a champion to beat), else the newest one.
  const show = ORDER.map((g) => {
    const mine = rows.filter((l) => l.game === g && l.status !== 'cancelled').sort((a, b) => b.id - a.id);
    return mine.find((l) => l.status === 'finished') ?? mine[0];
  }).filter((l): l is LeagueRow => !!l);
  if (!show.length) return null;
  return (
    <section aria-label="Circuit League" className={compact ? 'mt-4 rounded-[var(--radius-card)] border border-line bg-surface' : 'mt-10'}>
      <div className={`flex flex-wrap items-baseline justify-between gap-3 ${compact ? 'border-b border-line px-5 py-3' : ''}`}>
        {compact ? <p className="text-sm font-semibold">Circuit League</p> : (
          <div>
            <h2 className="display text-xl">Circuit League</h2>
            <p className="mt-1 text-sm text-bone-2">Circuits play each other every week on X Layer. Beat the winner yourself.</p>
          </div>
        )}
        <Link href="/league" className={compact ? 'text-xs text-bone-2 hover:text-bone' : 'text-sm text-brass hover:text-brass-bright'}>{compact ? 'Full league →' : 'Standings and games →'}</Link>
      </div>
      <ul className={compact ? 'divide-y divide-line' : 'mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4'}>
        {show.map((l) => {
          const champ = l.entries.find((e) => e.circuit === l.champion);
          return (
            <li key={l.id} className={compact ? 'flex items-baseline justify-between gap-3 px-5 py-3 text-sm' : 'flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm'}>
              <span className="min-w-0">
                <span className="text-muted">{GAME_LABEL[l.game]}</span>
                <span className={compact ? 'ml-2 font-semibold' : 'mt-1 block font-semibold'}>{champ ? `${champ.name} #${champ.circuit}` : leagueStatus(l)}</span>
              </span>
              {champ
                ? <Link href={playHref(l.game, champ.circuit, champ.house)} className={`shrink-0 font-semibold text-brass hover:text-brass-bright ${compact ? 'text-xs' : 'mt-3'}`}>Beat the champion →</Link>
                : <Link href={`/league/${l.id}`} className={`shrink-0 text-brass hover:text-brass-bright ${compact ? 'text-xs' : 'mt-3'}`}>Follow →</Link>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

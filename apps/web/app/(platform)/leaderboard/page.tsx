'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Avatar } from '@/components/account';
import { Loading, EmptyState, ErrorState, LinkButton } from '@/components/ui';

const GAMES = [['pool', '8-Ball Pool'], ['chess', 'Chess'], ['checkers', 'Checkers'], ['ludo', 'Ludo']] as const;
type Row = { id: string; name: string; avatar: string; rating: number; games: number; wins: number; losses: number; draws: number };

export default function Leaderboard() {
  const [game, setGame] = useState<string>('pool');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get('game');
    if (g && GAMES.some(([id]) => id === g)) setGame(g);
  }, []);
  useEffect(() => {
    setRows(null);
    setErr('');
    api<Row[]>(`/api/leaderboard/${game}`).then(setRows).catch(() => setErr('Could not reach the game server.'));
  }, [game, attempt]);

  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Rankings</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.4rem]">Leaderboard</h1>
      <p className="mt-3 text-sm text-bone-2">Ratings come only from rated quick-match games. Everyone starts at 1200.</p>
      <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Game">
        {GAMES.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={game === id} onClick={() => setGame(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${game === id ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface" role="tabpanel">
        {err && <div className="p-5"><ErrorState onRetry={() => setAttempt((a) => a + 1)}>{err}</ErrorState></div>}
        {!err && rows === null && <div className="px-5 py-6"><Loading label="Loading rankings" lines={4} /></div>}
        {rows && rows.length === 0 && (
          <EmptyState title="No rated matches yet" action={<LinkButton href={`/online?game=${game}`} variant="primary">Find a rated match</LinkButton>}>
            The first rated quick match in this game puts both players on the board.
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <ol className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 px-5 py-3">
                <span className="font-mono text-sm text-muted">{i + 1}</span>
                <Link href={`/players/${r.id}`} className="flex min-w-0 items-center gap-3 hover:text-brass"><Avatar user={r} /> <span className="truncate">{r.name}</span></Link>
                <span className="font-mono text-sm"><span className="text-bone">{r.rating}</span> <span className="text-muted">· {r.wins}W {r.losses}L {r.draws}D</span></span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

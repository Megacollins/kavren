'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Avatar } from '@/components/account';

const GAMES = [['pool', '8-Ball Pool'], ['chess', 'Chess'], ['checkers', 'Checkers'], ['ludo', 'Ludo']] as const;
type Row = { id: string; name: string; avatar: string; rating: number; games: number; wins: number; losses: number; draws: number };

export default function Leaderboard() {
  const [game, setGame] = useState<string>('pool');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRows(null);
    setErr('');
    api<Row[]>(`/api/leaderboard/${game}`).then(setRows).catch(() => setErr('Could not reach the game server.'));
  }, [game]);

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
        {err && <p className="px-6 py-10 text-center text-sm text-ember">{err}</p>}
        {!err && rows === null && <p className="px-6 py-10 text-center text-sm text-muted">Loading…</p>}
        {rows && rows.length === 0 && (
          <div className="px-6 py-14 text-center">
            <p className="font-semibold">No rated matches yet</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">The first rated quick match in this game puts both players on the board.</p>
          </div>
        )}
        {rows && rows.length > 0 && (
          <ol className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 px-5 py-3">
                <span className="font-mono text-sm text-muted">{i + 1}</span>
                <span className="flex items-center gap-3 truncate"><Avatar user={r} /> {r.name}</span>
                <span className="font-mono text-sm"><span className="text-bone">{r.rating}</span> <span className="text-muted">· {r.wins}W {r.losses}L {r.draws}D</span></span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

'use client';

// Home-page competition preview, built only from live server data: the current tournaments and the
// top of each game's leaderboard. Nothing here is a placeholder: empty data shows an empty state.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Avatar } from './account';

const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const STATUS: Record<string, string> = { open: 'Entries open', running: 'In progress', finished: 'Finished', cancelled: 'Cancelled' };

interface T { id: number; game: string; name: string; max_players: number; registration_ends: string; status: string; players: number }
interface Row { id: string; name: string; avatar: string; rating: number; games: number }

export function LiveCompetition() {
  const [tours, setTours] = useState<T[] | null>(null);
  const [boards, setBoards] = useState<Record<string, Row[]> | null>(null);
  const [tourErr, setTourErr] = useState<'' | 'off' | 'down'>('');
  const [boardErr, setBoardErr] = useState(false);

  useEffect(() => {
    api<T[]>('/api/tournaments')
      .then(setTours)
      .catch((e) => {
        setTours([]);
        setTourErr(e?.status === 503 ? 'off' : 'down'); // 503 = this server has tournaments switched off
      });
    Promise.all(Object.keys(GAME_NAME).map((g) => api<Row[]>(`/api/leaderboard/${g}`).then((r) => [g, r.slice(0, 3)] as const)))
      .then((pairs) => setBoards(Object.fromEntries(pairs)))
      .catch(() => {
        setBoards({});
        setBoardErr(true);
      });
  }, []);

  const current = tours?.filter((t) => t.status === 'open' || t.status === 'running') ?? [];
  const ranked = boards ? Object.entries(boards).filter(([, r]) => r.length > 0) : [];

  return (
    <div className="space-y-4">
      <div className="rounded-[var(--radius-card)] border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <p className="text-sm font-semibold">Tournaments</p>
          <Link href="/tournaments" className="text-xs text-bone-2 hover:text-bone">All tournaments →</Link>
        </div>
        {tours === null && <Skeleton lines={2} />}
        {tours && current.length === 0 && (
          <p className="px-5 py-8 text-center text-sm text-muted">{tourErr === 'down' ? 'Could not reach the game server. Try again in a moment.' : tourErr === 'off' ? 'Tournaments are not available on this server.' : 'No tournament is open right now. New brackets are announced on the tournaments page.'}</p>
        )}
        <ul className="divide-y divide-line">
          {current.slice(0, 3).map((t) => (
            <li key={t.id}>
              <Link href={`/tournaments/${t.id}`} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-4 hover:bg-raised">
                <span>
                  <span className="font-semibold">{t.name}</span>
                  <span className="ml-2 text-sm text-muted">{GAME_NAME[t.game]} · {t.players}/{t.max_players} players</span>
                </span>
                <span className={`rounded-full px-2.5 py-1 font-mono text-[10px] ${t.status === 'open' ? 'border border-felt-light/60 bg-felt-deep text-win' : 'border border-line text-bone-2'}`}>
                  {STATUS[t.status]}{t.status === 'open' ? ` · closes ${new Date(t.registration_ends).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-[var(--radius-card)] border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <p className="text-sm font-semibold">Top rated</p>
          <Link href="/leaderboard" className="text-xs text-bone-2 hover:text-bone">Full leaderboard →</Link>
        </div>
        {boards === null && <Skeleton lines={3} />}
        {boards && ranked.length === 0 && (
          <p className="px-5 py-8 text-center text-sm text-muted">{boardErr ? 'Could not reach the game server. Try again in a moment.' : 'No rated games yet. The first rated quick match puts both players on the board.'}</p>
        )}
        <div className="grid gap-px sm:grid-cols-2">
          {ranked.map(([g, rows]) => (
            <div key={g} className="px-5 py-4">
              <p className="eyebrow">{GAME_NAME[g]}</p>
              <ol className="mt-2 space-y-1.5">
                {rows.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-2 text-sm">
                    <span className="w-4 font-mono text-xs text-muted">{i + 1}</span>
                    <Avatar user={r} size={22} />
                    <span className="flex-1 truncate">{r.name}</span>
                    <span className="font-mono text-xs text-bone-2">{r.rating}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Skeleton({ lines }: { lines: number }) {
  return (
    <div className="space-y-3 px-5 py-5" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-raised" style={{ width: `${80 - i * 15}%` }} />
      ))}
    </div>
  );
}

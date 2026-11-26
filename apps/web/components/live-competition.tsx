'use client';

// Competition preview, built only from live server data: the current tournaments.
// Nothing here is a placeholder: empty data shows an empty state.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withLiveStatus } from '@/lib/tournament';
import { Skeleton as SharedSkeleton } from './ui';

const Skeleton = ({ lines }: { lines: number }) => <div className="px-5 py-5"><SharedSkeleton lines={lines} /></div>;

const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const STATUS: Record<string, string> = { open: 'Entries open', running: 'In progress', finished: 'Finished', cancelled: 'Cancelled' };

interface T { id: number; game: string; name: string; max_players: number; registration_ends: string; status: string; players: number }

export function LiveCompetition() {
  const [tours, setTours] = useState<T[] | null>(null);
  const [tourErr, setTourErr] = useState<'' | 'off' | 'down'>('');

  useEffect(() => {
    api<T[]>('/api/tournaments')
      .then((r) => setTours(r.map(withLiveStatus)))
      .catch((e) => {
        setTours([]);
        setTourErr(e?.status === 503 ? 'off' : 'down'); // 503 = this server has tournaments switched off
      });
  }, []);

  const current = tours?.filter((t) => t.status === 'open' || t.status === 'running') ?? [];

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
    </div>
  );
}

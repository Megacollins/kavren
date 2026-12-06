'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withLiveStatus } from '@/lib/tournament';
import { Loading, ErrorState, Pill } from '@/components/ui';

const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const STATUS: Record<string, string> = { open: 'Registration open', closed: 'Registration closed', running: 'In progress', finished: 'Finished', cancelled: 'Cancelled' };

interface Row { id: number; game: string; name: string; max_players: number; registration_ends: string; status: string; players: number }

export default function TournamentsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cfg, setCfg] = useState<{ enabled: boolean; contract?: string } | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState<'all' | 'open' | 'running' | 'finished'>('all');
  const [game, setGame] = useState<string>('all');
  useEffect(() => {
    api<{ enabled: boolean; contract?: string }>('/api/tournaments/config')
      .then((c) => {
        setCfg(c);
        if (c.enabled) return api<Row[]>('/api/tournaments').then((r) => setRows(r.map(withLiveStatus)));
        setRows([]);
      })
      .catch(() => setErr('Could not reach the game server.'));
  }, []);

  // Open brackets first, then running, then the rest, newest first within each.
  const rank: Record<string, number> = { open: 0, running: 1, closed: 2, finished: 3, cancelled: 4 };
  const shown = (rows ?? [])
    .filter((t) => (status === 'all' || t.status === status) && (game === 'all' || t.game === game))
    .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.id - a.id);

  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Compete</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.4rem]">Tournaments</h1>
      <p className="mt-4 max-w-2xl text-bone-2">
        Single-elimination brackets. Entries and every result are written to X Layer, so the bracket is a public record. Entering needs a wallet signature but no gas, no fee and no money at stake.
      </p>
      {cfg?.contract && (
        <p className="mt-3 font-mono text-xs text-muted">
          Contract{' '}
          <a className="text-bone-2 underline decoration-line-strong underline-offset-4 hover:text-brass" href={`https://www.okx.com/web3/explorer/xlayer/address/${cfg.contract}`} target="_blank" rel="noopener noreferrer">{cfg.contract}</a>
        </p>
      )}
      {rows && rows.length > 0 && (
        <div className="mt-8 flex flex-wrap gap-2">
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status" className="rounded-full border border-line bg-raised px-3 py-2 text-sm text-bone focus:border-brass">
            <option value="all">Any status</option>
            <option value="open">Registration open</option>
            <option value="running">In progress</option>
            <option value="finished">Finished</option>
          </select>
          <select value={game} onChange={(e) => setGame(e.target.value)} aria-label="Game" className="rounded-full border border-line bg-raised px-3 py-2 text-sm text-bone focus:border-brass">
            <option value="all">All games</option>
            {Object.entries(GAME_NAME).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </div>
      )}
      <div className="mt-4 space-y-3">
        {err && <ErrorState onRetry={() => location.reload()}>{err}</ErrorState>}
        {!err && rows === null && <Loading label="Loading tournaments" lines={3} />}
        {rows && rows.length === 0 && (
          <div className="rounded-[var(--radius-card)] border border-line bg-surface px-6 py-14 text-center">
            <p className="font-semibold">{cfg?.enabled === false ? 'Tournaments open soon' : 'No tournaments yet'}</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">New brackets are announced here. Rated quick matches are open any time.</p>
            <Link href="/home#online" className="mt-5 inline-block text-sm font-semibold text-brass">Play online →</Link>
          </div>
        )}
        {rows && rows.length > 0 && !rows.some((t) => t.status === 'open' || t.status === 'running') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <p className="text-sm text-bone-2"><span className="font-semibold text-bone">No tournament is taking entries right now.</span> The Circuit League runs every week, and quick matches are always open.</p>
            <span className="flex gap-2"><Link href="/league" className="rounded-full bg-brass px-4 py-2 text-sm font-semibold text-ink">Circuit League</Link><Link href="/home#online" className="rounded-full border border-line-strong px-4 py-2 text-sm font-semibold">Quick match</Link></span>
          </div>
        )}
        {rows && rows.length > 0 && shown.length === 0 && <p className="rounded-[var(--radius-card)] border border-line bg-surface px-6 py-8 text-center text-sm text-muted">No tournaments match these filters.</p>}
        {shown.map((t) => (
          <Link key={t.id} href={`/tournaments/${t.id}`} className="block rounded-[var(--radius-card)] border border-line bg-surface p-5 transition-colors hover:border-line-strong">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <span className="display text-2xl">{t.name}</span>
              <Pill tone={t.status === 'open' ? 'live' : t.status === 'running' ? 'warn' : 'neutral'}>{STATUS[t.status] ?? t.status}</Pill>
            </div>
            <p className="mt-2 text-sm text-bone-2">
              {GAME_NAME[t.game]} · {t.players}/{t.max_players} players · {t.status === 'open' ? `entries close ${new Date(t.registration_ends).toLocaleString()}` : t.status === 'closed' ? `entries closed ${new Date(t.registration_ends).toLocaleDateString()}` : `#${t.id} on X Layer`}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const STATUS: Record<string, string> = { open: 'Registration open', running: 'In progress', finished: 'Finished', cancelled: 'Cancelled' };

interface Row { id: number; game: string; name: string; max_players: number; registration_ends: string; status: string; players: number }

export default function TournamentsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cfg, setCfg] = useState<{ enabled: boolean; contract?: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<{ enabled: boolean; contract?: string }>('/api/tournaments/config')
      .then((c) => {
        setCfg(c);
        if (c.enabled) return api<Row[]>('/api/tournaments').then(setRows);
        setRows([]);
      })
      .catch(() => setErr('Could not reach the game server.'));
  }, []);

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
      <div className="mt-8 space-y-3">
        {err && <p className="text-sm text-ember">{err}</p>}
        {!err && rows === null && <p className="text-sm text-muted">Loading…</p>}
        {rows && rows.length === 0 && (
          <div className="rounded-[var(--radius-card)] border border-line bg-surface px-6 py-14 text-center">
            <p className="font-semibold">{cfg?.enabled === false ? 'Tournaments open soon' : 'No tournaments yet'}</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">New brackets are announced here. Rated quick matches are open any time.</p>
            <Link href="/online" className="mt-5 inline-block text-sm font-semibold text-brass">Play online →</Link>
          </div>
        )}
        {rows?.map((t) => (
          <Link key={t.id} href={`/tournaments/${t.id}`} className="block rounded-[var(--radius-card)] border border-line bg-surface p-5 transition-colors hover:border-line-strong">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <span className="display text-2xl">{t.name}</span>
              <span className={`rounded-full px-2.5 py-1 font-mono text-[10px] ${t.status === 'open' ? 'border border-felt-light/60 bg-felt-deep text-win' : 'border border-line text-muted'}`}>{STATUS[t.status] ?? t.status}</span>
            </div>
            <p className="mt-2 text-sm text-bone-2">
              {GAME_NAME[t.game]} · {t.players}/{t.max_players} players · {t.status === 'open' ? `entries close ${new Date(t.registration_ends).toLocaleString()}` : `#${t.id} on X Layer`}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

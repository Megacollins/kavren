'use client';

import type { Personality } from '@kavren/circuits';
import { Button } from '../ui';

export type Opponent = { kind: 'friend' } | { kind: 'circuit'; key: string };

/** Opponent picker: a friend on this device, or one of the game's circuit personalities. */
export function OpponentPicker({
  value,
  onChange,
  personalities,
  friendLabel = 'Friend on this device',
}: {
  value: Opponent;
  onChange: (o: Opponent) => void;
  personalities: Personality[];
  friendLabel?: string;
}) {
  const id = value.kind === 'friend' ? 'friend' : value.key;
  return (
    <label className="block">
      <span className="eyebrow">Opponent</span>
      <select
        value={id}
        onChange={(e) => onChange(e.target.value === 'friend' ? { kind: 'friend' } : { kind: 'circuit', key: e.target.value })}
        className="mt-2 w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-sm text-bone focus:border-brass"
      >
        {personalities.map((p) => (
          <option key={p.key} value={p.key}>
            Circuit · {p.name}
            {p.onchain ? ` (X Layer #${p.onchain.id})` : ' (preview)'}
          </option>
        ))}
        <option value="friend">{friendLabel}</option>
      </select>
    </label>
  );
}

export function StatusLine({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'win' | 'loss' | 'turn' }) {
  const color = tone === 'win' ? 'text-win' : tone === 'loss' ? 'text-ember' : tone === 'turn' ? 'text-brass' : 'text-bone';
  return (
    <p role="status" aria-live="polite" className={`display text-2xl ${color}`}>
      {children}
    </p>
  );
}

export function GameLayout({ title, board, side, wide = false, online }: { title: string; board: React.ReactNode; side: React.ReactNode; wide?: boolean; online?: string }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
      <p className="eyebrow">Play</p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display mt-2 text-[2.2rem] sm:text-[2.8rem]">{title}</h1>
        {online && <a href={`/home?game=${online}#online`} className="rounded-full border border-line-strong px-4 py-2 text-sm hover:border-bone-2">Play online →</a>}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start [@media(orientation:landscape)_and_(max-height:540px)]:grid-cols-[minmax(0,1fr)_17rem] [@media(orientation:landscape)_and_(max-height:540px)]:items-start">
        <div className={wide ? "w-full min-w-0" : "mx-auto w-full min-w-0 max-w-[min(100%,calc(100dvh-9rem))]"}>{board}</div>
        <aside className="space-y-4">{side}</aside>
      </div>
    </section>
  );
}

export function SmallButton({ onClick, children, primary = false, disabled = false }: { onClick: () => void; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  return (
    <Button variant={primary ? 'primary' : 'secondary'} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

/** Result panel laid over the board when a local game ends. */
export function GameOverPanel({ title, tone, reason, moves, onNew, onReview, online }: { title: string; tone: 'win' | 'loss' | 'neutral'; reason: string; moves?: number; onNew: () => void; onReview?: () => void; online?: string }) {
  const color = tone === 'win' ? 'text-win' : tone === 'loss' ? 'text-ember' : 'text-bone';
  return (
    <div className="absolute inset-0 grid place-items-center rounded-[10px] bg-ink/70 p-4 backdrop-blur-[2px] animate-rise" role="dialog" aria-label="Game over">
      <div className="w-full max-w-xs rounded-[var(--radius-card)] border border-line bg-surface p-5 text-center shadow-2xl">
        <p className="eyebrow">Game over</p>
        <p className={`display mt-2 text-3xl ${color}`}>{title}</p>
        <p className="mt-1 text-sm text-bone-2">{reason}{moves ? ` · ${Math.ceil(moves / 2)} moves` : ''}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={onNew}>Play again</Button>
          {onReview && <Button variant="secondary" onClick={onReview}>Review moves</Button>}
        </div>
        {online && <a href={`/home?game=${online}#online`} className="mt-4 inline-block text-xs text-brass underline underline-offset-4">Play someone online</a>}
      </div>
    </div>
  );
}

/** Step through a finished or running game: first, back, forward, live. */
export function MoveStepper({ total, view, onView }: { total: number; view: number | null; onView: (v: number | null) => void }) {
  const at = view ?? total;
  const go = (n: number) => onView(n >= total ? null : Math.max(0, n));
  const btn = 'rounded-full border border-line-strong px-2.5 py-1 font-mono text-xs hover:border-bone-2 disabled:opacity-40';
  return (
    <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
      <div className="flex gap-1.5">
        <button type="button" className={btn} onClick={() => go(0)} disabled={at === 0} aria-label="Start position">⏮</button>
        <button type="button" className={btn} onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous move">◀</button>
        <button type="button" className={btn} onClick={() => go(at + 1)} disabled={view === null} aria-label="Next move">▶</button>
        <button type="button" className={btn} onClick={() => onView(null)} disabled={view === null} aria-label="Current position">⏭</button>
      </div>
      <span className="font-mono text-[11px] text-muted" aria-live="polite">{view === null ? 'live' : `move ${Math.ceil(at / 2)}${at % 2 ? '' : '…'} · ${at}/${total}`}</span>
    </div>
  );
}

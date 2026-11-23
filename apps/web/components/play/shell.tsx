'use client';

import type { Personality } from '@kavren/circuits';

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
        {online && <a href={`/online?game=${online}`} className="rounded-full border border-line-strong px-4 py-2 text-sm hover:border-bone-2">Play online →</a>}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className={wide ? "w-full min-w-0" : "mx-auto w-full min-w-0 max-w-[min(100%,calc(100dvh-9rem))]"}>{board}</div>
        <aside className="space-y-4">{side}</aside>
      </div>
    </section>
  );
}

export function SmallButton({ onClick, children, primary = false, disabled = false }: { onClick: () => void; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${primary ? 'bg-brass text-ink hover:bg-brass-bright' : 'border border-line-strong text-bone hover:border-bone-2'}`}
    >
      {children}
    </button>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PERSONALITIES, FEATURE_GUIDE, KAVREN_PROCESSOR, PUBLISHED_CIRCUITS } from '@kavren/circuits';
import type { GameId } from '@kavren/engine';
import { api } from '@/lib/api';
import type { CommunityRow } from '@/components/play/community';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };

function Weights({ game, weights }: { game: GameId; weights: number[] }) {
  const max = 15;
  return (
    <ul className="mt-3 space-y-1">
      {FEATURE_GUIDE[game].map((f, i) => (
        <li key={f.label} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-[11px]">
          <span className="truncate text-muted">{f.label}</span>
          <span className="relative h-1.5 rounded-full bg-raised">
            <span
              className="absolute top-0 h-full rounded-full"
              style={weights[i] >= 0
                ? { left: '50%', width: `${(weights[i] / max) * 50}%`, background: 'var(--color-win)' }
                : { right: '50%', width: `${(-weights[i] / max) * 50}%`, background: 'var(--color-ember)' }}
            />
            <span className="absolute left-1/2 top-[-2px] h-[10px] w-px bg-line-strong" />
          </span>
          <span className="text-right font-mono text-bone-2">{weights[i] > 0 ? '+' : ''}{weights[i]}</span>
        </li>
      ))}
    </ul>
  );
}

export default function CircuitsPage() {
  const [game, setGame] = useState<GameId | 'all'>('all');
  const [community, setCommunity] = useState<CommunityRow[] | null>(null);
  useEffect(() => {
    api<CommunityRow[]>('/api/circuits').then(setCommunity).catch(() => setCommunity([]));
  }, []);
  const show = (g: GameId) => game === 'all' || game === g;

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Circuit Gallery</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">Opponents on X Layer</h1>
      <p className="mt-4 max-w-2xl text-bone-2">
        Every opponent here is a circuit on the Kavren processor. Its weights are exactly what it was built from, checked against the chain. Pick one to play, or start from one in the Studio.
      </p>
      <p className="mt-2 font-mono text-xs text-muted">
        Processor <a className="underline underline-offset-4 hover:text-brass" href={`${EXPLORER}/address/${KAVREN_PROCESSOR.circuits}`} target="_blank" rel="noopener noreferrer">{KAVREN_PROCESSOR.circuits}</a>
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Game">
        {(['all', 'chess', 'checkers', 'ludo', 'pool'] as const).map((g) => (
          <button key={g} role="radio" aria-checked={game === g} onClick={() => setGame(g)} className={`rounded-full px-4 py-2 text-sm font-semibold ${game === g ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>
            {g === 'all' ? 'All' : GAME_NAME[g]}
          </button>
        ))}
        <Link href="/studio" className="ml-auto rounded-full border border-line-strong px-4 py-2 text-sm font-semibold hover:border-bone-2">Build your own →</Link>
      </div>

      <h2 className="eyebrow mt-10">Kavren opponents</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PERSONALITIES.filter((p) => show(p.game)).map((p) => {
          const rec = PUBLISHED_CIRCUITS.find((c) => c.id === p.onchain?.id);
          return (
            <li key={p.key} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold">{p.name} <span className="text-sm font-normal text-muted">· {GAME_NAME[p.game]}</span></p>
                <a href={`${EXPLORER}/tx/${p.onchain?.tx}`} target="_blank" rel="noopener noreferrer" className="font-mono text-[11px] text-win underline underline-offset-2">#{p.onchain?.id.toString()} ↗</a>
              </div>
              <p className="mt-1 text-xs text-bone-2">{p.blurb}</p>
              <Weights game={p.game} weights={p.scorer.weights} />
              <div className="mt-auto flex gap-3 pt-4 text-sm">
                <Link className="font-semibold text-brass" href={`/play/${p.game}`}>Play</Link>
                <span className="font-mono text-[11px] text-muted">{rec?.gates} NAND</span>
              </div>
            </li>
          );
        })}
      </ul>

      <h2 className="eyebrow mt-12">From the community</h2>
      {community === null && <p className="mt-4 text-sm text-muted">Loading…</p>}
      {community && community.filter((c) => show(c.game)).length === 0 && (
        <div className="mt-4 rounded-[var(--radius-card)] border border-line bg-surface px-6 py-10 text-center">
          <p className="font-semibold">No community circuits yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Be the first: tune an opponent in the Studio and publish it under your name.</p>
          <Link href="/studio" className="mt-4 inline-block text-sm font-semibold text-brass">Open Circuit Studio →</Link>
        </div>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {community?.filter((c) => show(c.game)).map((c) => (
          <li key={c.id} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{c.name} <span className="text-sm font-normal text-muted">· {GAME_NAME[c.game]}</span></p>
              {c.tx ? <a href={`${EXPLORER}/tx/${c.tx}`} target="_blank" rel="noopener noreferrer" className="font-mono text-[11px] text-win underline underline-offset-2">#{c.id} ↗</a> : <span className="font-mono text-[11px] text-win">#{c.id}</span>}
            </div>
            <p className="mt-1 text-xs text-bone-2">by {c.author_name ?? 'a player'} · <span className="font-mono">{c.author_address.slice(0, 6)}…{c.author_address.slice(-4)}</span></p>
            <Weights game={c.game} weights={c.weights} />
            <div className="mt-auto flex gap-3 pt-4 text-sm">
              <Link className="font-semibold text-brass" href={`/play/${c.game}?opponent=community:${c.id}`}>Play</Link>
              <span className="font-mono text-[11px] text-muted">{c.gates} NAND</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

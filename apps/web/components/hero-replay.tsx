'use client';

import { useEffect, useState } from 'react';
import { ChessBoard } from './chess-board';
import data from '@/lib/showcase-game.json';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer/address/';

/** Replays the real Phase-1 mainnet game: every move here was chosen by eval() of a Kavren circuit on X Layer. */
export function HeroReplay() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const ply = data.plies[i];

  useEffect(() => {
    if (!playing) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setI((n) => (n + 1) % data.plies.length), reduce ? 4000 : 2400);
    return () => clearTimeout(t);
  }, [i, playing]);

  const max = Math.max(...ply.top.map((c) => c.score), 1);
  const moveNo = Math.floor(i / 2) + 1;

  return (
    <figure className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
      <div className="relative">
        <ChessBoard fen={ply.after} highlight={[ply.uci.slice(0, 2), ply.uci.slice(2, 4)]} label={`Move ${moveNo}: ${ply.san}, chosen by circuit #${ply.circuit.id}`} />
      </div>

      <figcaption className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface/80 p-4 backdrop-blur">
        <div className="flex items-center justify-between">
          <span className="eyebrow">Circuit #{ply.circuit.id}</span>
          <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">{ply.circuit.name}</span>
        </div>
        <p className="mt-3 text-sm text-bone-2">
          Move {moveNo}{i % 2 ? '…' : '.'} considered <span className="text-bone">{ply.considered}</span> legal moves and played
        </p>
        <p className="display mt-1 text-4xl text-brass">{ply.san}</p>

        <ol className="mt-4 space-y-1.5" aria-label="Top scored candidates">
          {ply.top.map((c, k) => (
            <li key={c.san + k} className="grid grid-cols-[3.2rem_1fr_1.5rem] items-center gap-2 font-mono text-xs">
              <span className={c.san === ply.san ? 'text-bone' : 'text-muted'}>{c.san}</span>
              <span className="h-1.5 rounded-full bg-raised">
                <span
                  className="block h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${(c.score / max) * 100}%`, background: c.san === ply.san ? 'var(--color-brass)' : 'var(--color-line-strong)' }}
                />
              </span>
              <span className="text-right text-muted">{c.score}</span>
            </li>
          ))}
        </ol>

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between font-mono text-[10px] text-muted">
            <span>scored on X Layer in {ply.evalMs} ms</span>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="rounded-full border border-line px-2 py-0.5 text-bone-2 hover:border-line-strong"
              aria-pressed={!playing}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
          </div>
          <a
            href={EXPLORER + data.processor}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 block truncate font-mono text-[10px] text-bone-2 underline decoration-line-strong underline-offset-4 hover:text-brass"
          >
            Processor {data.processor.slice(0, 8)}…{data.processor.slice(-4)} ↗
          </a>
        </div>
      </figcaption>
    </figure>
  );
}

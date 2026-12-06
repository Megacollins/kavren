'use client';

import Link from 'next/link';
import type { Decision, Personality } from '@kavren/circuits';
import { VerifyScores } from '../verify';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';

/** Shows how the circuit opponent made its last choice: candidates, scores, and where they were computed. */
export function DecisionCard({ p, d, thinking, relabel = (l) => l, wideLabels = false }: { p: Personality; d: Decision | null; thinking: boolean; relabel?: (label: string) => string; wideLabels?: boolean }) {
  const ranked = d ? d.candidates.map((c, i) => ({ ...c, score: d.scores[i] })).sort((a, b) => b.score - a.score).slice(0, 5) : [];
  const max = Math.max(1, ...ranked.map((r) => r.score));
  return (
    <section aria-label="Circuit opponent" className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Circuit opponent</p>
          <p className="mt-1 font-semibold">{p.onchain ? <Link href={`/circuits/${p.onchain.id}`} className="hover:text-brass" title="Record and history">{p.name}</Link> : p.name}</p>
          <p className="text-xs text-muted">{p.blurb}</p>
        </div>
        {p.onchain ? (
          <a
            href={`${EXPLORER}/tx/${p.onchain.tx}`}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-full border border-felt-light/60 bg-felt-deep px-2.5 py-1 font-mono text-[10px] text-win hover:border-win"
          >
            X Layer #{p.onchain.id.toString()} ↗
          </a>
        ) : (
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-muted">not yet published</span>
        )}
      </div>

      <div className="mt-4 min-h-[9.5rem]" aria-live="polite">
        {thinking && <p className="text-sm text-bone-2">Scoring every legal move…</p>}
        {!thinking && !d && <p className="text-sm text-muted">Its reasoning appears here after each move.</p>}
        {!thinking && d && (
          <>
            <p className="text-sm text-bone-2">
              Rated <span className="text-bone">{d.candidates.length}</span> options, played <span className="font-semibold text-brass">{relabel(d.label)}</span>
              {d.tied > 1 && <span className="text-muted"> (tie of {d.tied}, broken by the match seed)</span>}
            </p>
            <ol className="mt-3 space-y-1.5">
              {ranked.map((c) => (
                <li key={c.action} className={`grid ${wideLabels ? 'grid-cols-[minmax(0,11rem)_1fr_1.5rem]' : 'grid-cols-[5.5rem_1fr_1.5rem]'} items-center gap-2 font-mono text-xs`}>
                  <span className={`truncate ${c.action === d.action ? 'text-bone' : 'text-muted'}`}>{relabel(c.label)}</span>
                  <span className="h-1.5 rounded-full bg-raised">
                    <span className="block h-full rounded-full" style={{ width: `${(c.score / max) * 100}%`, background: c.action === d.action ? 'var(--color-brass)' : 'var(--color-line-strong)' }} />
                  </span>
                  <span className="text-right text-muted">{c.score}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 font-mono text-[10px] leading-relaxed text-muted">
              {d.source === 'x-layer' && <>Scored by eval() on X Layer in {d.ms} ms · local check {d.agreed ? 'agrees' : 'DISAGREES'}</>}
              {d.source === 'local-fallback' && <>X Layer did not answer in time. Scored locally with the same circuit.</>}
              {d.source === 'local-unpublished' && <>Scored locally by this circuit. It is not on X Layer yet.</>}
            </p>
            {p.onchain && <VerifyScores key={`${p.key}-${d.action}-${d.ms}`} circuit={Number(p.onchain.id)} candidates={d.candidates} check={(x) => x.every((v, i) => v === d.scores[i])} />}
          </>
        )}
      </div>
    </section>
  );
}

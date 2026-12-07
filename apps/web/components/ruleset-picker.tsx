'use client';

import { useRef } from 'react';
import { rulesOf, rulesetOf, type RuleValues } from '@kavren/engine';
import { openRulesets, rulesetLabel } from '@/lib/rulesets';

/** Every rule of a match, options included. */
export function RuleList({ game, config }: { game: string; config?: { ruleset?: string; rules?: any } }) {
  return <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-bone-2">{rulesOf(game, config).map((x) => <li key={x}>{x}</li>)}</ul>;
}

/** "How it plays": the full rules, in a sheet. With `rules`, the options of that match; otherwise the rated ones. */
export function RulesSheet({ game, ruleset, rules, className = '' }: { game: string; ruleset?: string; rules?: RuleValues; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const r = rulesetOf(game, { ruleset });
  if (!r) return null;
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={`text-xs font-semibold text-brass underline underline-offset-4 hover:text-brass-bright ${className}`}>How it plays</button>
      <dialog
        ref={ref}
        aria-label={`${r.name} rules`}
        onClick={(e) => e.target === ref.current && ref.current.close()}
        className="m-auto max-h-[85dvh] w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-[var(--radius-card)] border border-line bg-surface p-0 text-bone backdrop:bg-ink/75"
      >
        <div className="p-5 sm:p-6">
          <p className="eyebrow">How it plays</p>
          <h2 className="display mt-2 text-2xl">{rulesetLabel(r)}</h2>
          <div className="mt-4"><RuleList game={game} config={{ ruleset: r.id, rules }} /></div>
          {!rules && r.options.length > 0 && <p className="mt-4 text-sm text-muted">These are the rated rules. In private rooms and on one device you can change: {r.options.map((o) => o.label.toLowerCase()).join(', ')}.</p>}
          <button type="button" onClick={() => ref.current?.close()} className="mt-5 rounded-full bg-brass px-5 py-2 text-sm font-semibold text-ink">Got it</button>
        </div>
      </dialog>
    </>
  );
}

/** Choose how to play a game. Renders nothing when the game has one ruleset open. */
export function RulesetPicker({ game, value, onChange, disabled = false, stack = false }: { game: string; value?: string; onChange: (id: string) => void; disabled?: boolean; stack?: boolean }) {
  const list = openRulesets(game);
  if (!list.length) return null;
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="eyebrow">Rules</legend>
      <div role="radiogroup" aria-label="Rules" className={`mt-2 grid gap-2 ${stack ? '' : 'sm:grid-cols-2'}`}>
        {list.map((r) => {
          const on = r.id === value;
          return (
            <div key={r.id} className={`rounded-xl border p-3 ${on ? 'border-brass bg-brass/10' : 'border-line bg-surface'} ${disabled ? 'opacity-60' : ''}`}>
              <button type="button" role="radio" aria-checked={on} onClick={() => onChange(r.id)} className="flex w-full items-start gap-2.5 text-left">
                <span aria-hidden="true" className={`mt-1 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border ${on ? 'border-brass' : 'border-line-strong'}`}>{on && <span className="h-2 w-2 rounded-full bg-brass" />}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{rulesetLabel(r)}</span>
                  <span className="mt-0.5 block text-xs text-bone-2">{r.line}</span>
                </span>
              </button>
              <RulesSheet game={game} ruleset={r.id} className="ml-[1.6rem] mt-1.5" />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The options of a ruleset, set by the host of an unrated match. Renders nothing when there are none. */
export function RuleOptions({ game, ruleset, value, onChange }: { game: string; ruleset?: string; value?: RuleValues; onChange: (v: RuleValues) => void }) {
  const r = rulesetOf(game, { ruleset });
  if (!r?.options.length) return null;
  const v = r.clean(value);
  return (
    <fieldset className="space-y-3 text-sm">
      <legend className="sr-only">Options</legend>
      {r.options.map((o) => o.choices ? (
        <div key={o.key}>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={o.label}>
            {o.choices.map((c) => (
              <button key={c.value} type="button" role="radio" aria-checked={v[o.key] === c.value} onClick={() => onChange({ ...v, [o.key]: c.value })} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${v[o.key] === c.value ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>{c.label}</button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{o.help}</p>
        </div>
      ) : (
        <label key={o.key} className="flex cursor-pointer items-start gap-2.5">
          <input type="checkbox" checked={v[o.key] === true} onChange={(e) => onChange({ ...v, [o.key]: e.target.checked })} className="mt-1 accent-[var(--color-brass)]" />
          <span><span className="block">{o.label}</span><span className="block text-xs text-muted">{o.help}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

/** The same options folded away beside a local game; changing one starts a new game. */
export function LocalOptions(p: { game: string; ruleset?: string; value?: RuleValues; onChange: (v: RuleValues) => void }) {
  if (!rulesetOf(p.game, { ruleset: p.ruleset })?.options.length) return null;
  return (
    <details className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <summary className="cursor-pointer text-sm font-semibold">Optional rules</summary>
      <div className="mt-3"><RuleOptions {...p} /></div>
      <p className="mt-3 text-xs text-muted">Changing one starts a new game. Rated games online always use the standard set.</p>
    </details>
  );
}

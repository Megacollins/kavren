'use client';

import { useRef } from 'react';
import { rulesetOf, type NaijaRules } from '@kavren/engine';
import { openRulesets, rulesetLabel } from '@/lib/rulesets';

/** "How it plays": the full rules of one ruleset, in a sheet. */
export function RulesSheet({ game, ruleset, className = '' }: { game: string; ruleset?: string; className?: string }) {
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
          <p className="mt-1 text-sm text-bone-2">{r.line}</p>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-bone-2">{r.rules.map((x) => <li key={x}>{x}</li>)}</ul>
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
      <div className={`mt-2 grid gap-2 ${stack ? '' : 'sm:grid-cols-2'}`}>
        {list.map((r) => {
          const on = r.id === value;
          return (
            <div key={r.id} className={`rounded-xl border p-3 ${on ? 'border-brass bg-brass/10' : 'border-line bg-surface'} ${disabled ? 'opacity-60' : ''}`}>
              <label className="flex cursor-pointer items-start gap-2.5">
                <input type="radio" name={`rules-${game}`} checked={on} onChange={() => onChange(r.id)} className="mt-1 accent-[var(--color-brass)]" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{rulesetLabel(r)}</span>
                  <span className="mt-0.5 block text-xs text-bone-2">{r.line}</span>
                </span>
              </label>
              <RulesSheet game={game} ruleset={r.id} className="ml-[1.6rem] mt-1.5" />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Naija Ludo house rules, set before an unrated game. */
export function HouseRules({ value, onChange }: { value: NaijaRules; onChange: (r: NaijaRules) => void }) {
  const toggle = (k: 'extraOnCapture' | 'safeSquares', label: string) => (
    <label className="flex items-center gap-2"><input type="checkbox" checked={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.checked })} className="accent-[var(--color-brass)]" />{label}</label>
  );
  return (
    <fieldset className="space-y-2 text-sm text-bone-2">
      <legend className="eyebrow mb-2">House rules</legend>
      <label className="flex flex-wrap items-center gap-2">
        Roll again on
        <select value={value.extraRoll} onChange={(e) => onChange({ ...value, extraRoll: e.target.value as NaijaRules['extraRoll'] })} className="rounded-md border border-line bg-ink px-2 py-1 text-bone">
          <option value="double-six">double 6</option>
          <option value="six">any 6</option>
          <option value="none">nothing</option>
        </select>
      </label>
      {toggle('extraOnCapture', 'Roll again after a capture')}
      {toggle('safeSquares', 'Start and star squares are safe')}
    </fieldset>
  );
}

'use client';

// The two-dice table, shared by local and online Naija Ludo. The player builds a turn one die at a time and sees
// it on the board; the finished turn is reported as one action. The engine decides what is legal throughout.

import { useEffect, useMemo, useState } from 'react';
import { encodePlan, naijaPlans, naijaStep, type NaijaState, type NaijaStep } from '@kavren/engine';
import { Board, Die, NAME } from './ludo-game';

const same = (a: NaijaStep, b: NaijaStep) => a.die === b.die && a.token === b.token;

export function NaijaTable({ s, canAct, onAction, dice, children }: { s: NaijaState; canAct: boolean; onAction: (a: string) => void; dice?: readonly number[] | null; children?: React.ReactNode }) {
  const [first, setFirst] = useState<NaijaStep | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    setFirst(null);
    setSel(null);
  }, [s]);

  const plans = useMemo(() => (canAct && s.dice ? naijaPlans(s) : []), [s, canAct]);
  const open = first ? plans.filter((p) => p.steps.length === 2 && same(p.steps[0], first)) : plans;
  const n = first ? 1 : 0;
  const tokens = [...new Set(open.map((p) => p.steps[n].token))];
  const shown = first && s.dice ? { ...s, tokens: naijaStep(s, s, first)!.tokens } : s;

  /** The dice this token can use now (a double is offered once), and the best way to use both on it. */
  const optionsFor = (t: number) => {
    const singles = ([0, 1] as const).filter((d) => open.some((p) => same(p.steps[n], { die: d, token: t })));
    const both = first ? [] : open.filter((p) => p.steps.length === 2 && p.steps.every((x) => x.token === t)).sort((a, b) => b.captured.length - a.captured.length);
    return { singles: s.dice && s.dice[0] === s.dice[1] ? singles.slice(0, 1) : singles, both: both[0] ?? null };
  };

  function use(step: NaijaStep) {
    setSel(null);
    const next = open.filter((p) => same(p.steps[n], step));
    if (!first && next.some((p) => p.steps.length === 2)) return setFirst(step);
    onAction(encodePlan({ steps: first ? [first, step] : [step] }));
  }
  function tap(t: number) {
    const o = optionsFor(t);
    if (o.singles.length === 1 && !o.both) return use({ die: o.singles[0], token: t });
    setSel(sel === t ? null : t);
  }

  const face = s.lost && !s.dice ? s.lost.dice : dice ?? s.dice;
  const two = s.rules.dice === 2;
  const opts = sel !== null ? optionsFor(sel) : null;
  const left = first && s.dice ? s.dice[first.die === 0 ? 1 : 0] : null;
  const lost = s.lost && !s.dice ? `Three ${two ? 'double ' : ''}sixes: ${NAME[s.colours[s.lost.seat]]}'s turn ended. ` : '';
  const hint = lost + (!canAct ? '' : !s.dice ? (s.again ? 'Roll again.' : two ? 'Roll the dice.' : 'Roll the die.') : !plans.length ? 'No move with that roll.' : first ? `Now play the ${left}.` : sel !== null ? '' : two ? 'Tap a token, then choose a die.' : 'Tap a token to move it.');
  const btn = 'rounded-full px-4 py-2.5 text-sm font-semibold';
  return (
    <div>
      <div className="relative">
        <Board s={shown} movable={canAct ? tokens : []} selected={sel} onToken={tap} />
        {children}
      </div>
      <div className="mt-3 rounded-[var(--radius-card)] border border-line bg-surface p-3">
        <div className="flex items-center gap-3">
          <div className="flex gap-2" role="group" aria-label="Dice">
            {([0, 1] as const).slice(0, s.rules.dice).map((d) => (
              <span key={d} className={first?.die === d ? 'opacity-35' : ''}><Die value={face?.[d] ?? null} spin={s.dice ? s.rolls + d : 0} small /></span>
            ))}
          </div>
          <p role="status" className="min-w-0 flex-1 text-sm text-bone-2">{hint}</p>
          {canAct && !s.dice && <button type="button" onClick={() => onAction('r')} className={`${btn} bg-brass text-ink hover:bg-brass-bright`}>Roll</button>}
          {first && <button type="button" onClick={() => { setFirst(null); setSel(null); }} className={`${btn} border border-line-strong`}>Undo</button>}
        </div>
        {opts && s.dice && sel !== null && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Token ${sel + 1}: choose a die`}>
            {opts.singles.map((d) => (
              <button key={d} type="button" onClick={() => use({ die: d, token: sel })} className={`${btn} border border-brass text-brass hover:bg-brass/10`}>
                {s.tokens[s.turn][sel] === -1 && !first ? 'Come out with the 6' : `Use the ${s.dice![d]}`}
              </button>
            ))}
            {opts.both && <button type="button" onClick={() => onAction(encodePlan(opts.both!))} className={`${btn} bg-brass text-ink hover:bg-brass-bright`}>Use both on this token</button>}
          </div>
        )}
      </div>
    </div>
  );
}

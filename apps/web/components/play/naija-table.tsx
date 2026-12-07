'use client';

// The Naija Ludo table, shared by local and online play. Each die is one move, reported as soon as it is played; the
// engine (and online, the server) decides what is legal and which die is left.

import { useEffect, useMemo, useState } from 'react';
import { encodeNaija, housesOf, ludoNaija, naijaMoves, naijaSide, tokenAt, HOME, TAKEN, type NaijaState } from '@kavren/engine';
import { Board, Die, HEX, NAME } from './ludo-game';

/** One ring colour per player, drawn round every house they hold. */
export const RING = ['#f0c36a', '#8fc7ff', '#d3a4ff', '#ff9f8c'];

export function NaijaTable({ s, names, canAct, onAction, dice, children }: { s: NaijaState; names: string[]; canAct: boolean; onAction: (a: string) => void; dice?: readonly number[] | null; children?: React.ReactNode }) {
  const [sel, setSel] = useState<number | null>(null);
  const [queued, setQueued] = useState<string | null>(null); // the second die of "both on this token"
  const moves = useMemo(() => (canAct && s.dice ? naijaMoves(s) : []), [s, canAct]);
  const tokens = [...new Set(moves.map((m) => m.token))];
  useEffect(() => setSel(null), [s]);

  // Play the queued die once the first has been accepted. Retried until the table moves on.
  useEffect(() => {
    if (!queued || !s.dice || !s.used.includes(true)) return;
    if (!moves.some((m) => encodeNaija(m) === queued)) return setQueued(null);
    const t = setInterval(() => onAction(queued), 300);
    return () => clearInterval(t);
  }, [queued, s, moves, onAction]);
  useEffect(() => { if (!s.dice) setQueued(null); }, [s.dice]);

  /** The dice this token can use now (a double is offered once), and a way to use both on it. */
  const optionsFor = (token: number) => {
    const can = moves.filter((m) => m.token === token).map((m) => m.die);
    const both = s.used.includes(true) || s.rules.dice === 1 ? undefined : can.find((d) => {
      const after = ludoNaija.apply(s, encodeNaija({ die: d, token }));
      return after.dice && after.turn === s.turn && naijaMoves(after).some((m) => m.token === token);
    });
    const left = s.dice && !s.used.includes(true) && s.dice[0] === s.dice[1] ? can.slice(0, 1) : can;
    return { left, both };
  };
  function tap(token: number) {
    if (queued) return;
    const o = optionsFor(token);
    if (o.left.length === 1 && o.both === undefined) return onAction(encodeNaija({ die: o.left[0], token }));
    setSel(sel === token ? null : token);
  }

  const two = s.rules.dice === 2;
  const face = s.lost && !s.dice ? s.lost.dice : s.dice ?? dice;
  const opts = sel !== null ? optionsFor(sel) : null;
  const chosen = sel !== null ? tokenAt(s, s.turn, sel) : null;
  const who = (house: number) => names[s.owners[house]];
  const spare = s.dice && s.used.includes(true) ? s.dice[s.used.indexOf(false)] : null;
  const took = s.capture && `${who(s.capture.house)} captured with ${NAME[s.colours[s.capture.house]]}: that token is home. ${s.capture.victims.map((v) => `${NAME[s.colours[v.house]]}`).join(' and ')} back to base.`;
  const hint = s.lost && !s.dice
    ? `Three ${two ? 'double ' : ''}sixes: ${names[s.lost.seat]} lost the turn.`
    : !canAct ? '' : !s.dice ? (s.again ? 'Roll again.' : two ? 'Roll the dice.' : 'Roll the die.') : !moves.length ? 'No move with that roll.' : spare !== null ? `Now play the ${spare}.` : sel !== null ? '' : two ? 'Tap a token, then choose a die.' : 'Tap a token to move it.';
  const btn = 'rounded-full px-4 py-2.5 text-sm font-semibold';
  return (
    <div>
      <div className="relative">
        <Board s={s} movable={queued ? [] : tokens} selected={sel} onToken={tap} teams={{ owners: s.owners, names, rings: RING, dim: canAct && !!s.dice }} />
        {children}
      </div>
      <div className="mt-3 rounded-[var(--radius-card)] border border-line bg-surface p-3">
        <div className="flex items-center gap-3">
          <div className="flex gap-2" role="group" aria-label="Dice">
            {([0, 1] as const).slice(0, s.rules.dice).map((d) => (
              <span key={d} className={s.dice && s.used[d] ? 'opacity-30' : ''}><Die value={face?.[d] ?? null} spin={s.dice ? s.rolls + d : 0} small />{s.dice && s.used[d] && <span className="sr-only">played</span>}</span>
            ))}
          </div>
          <p role="status" className="min-w-0 flex-1 text-sm text-bone-2">{took && <span className="block text-brass">{took}</span>}{hint}</p>
          {canAct && !s.dice && <button type="button" onClick={() => onAction('r')} className={`${btn} bg-brass text-ink hover:bg-brass-bright`}>Roll</button>}
        </div>
        {opts && s.dice && sel !== null && chosen && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`${NAME[s.colours[chosen.house]]} token ${chosen.token + 1}: choose a die`}>
            {opts.left.map((d) => (
              <button key={d} type="button" onClick={() => { setSel(null); onAction(encodeNaija({ die: d, token: sel })); }} className={`${btn} border border-brass text-brass hover:bg-brass/10`}>
                {s.tokens[chosen.house][chosen.token] === -1 ? 'Come out with the 6' : `Use the ${s.dice![d]}`}
              </button>
            ))}
            {opts.both !== undefined && (
              <button type="button" onClick={() => { setQueued(encodeNaija({ die: opts.both === 0 ? 1 : 0, token: sel })); setSel(null); onAction(encodeNaija({ die: opts.both!, token: sel })); }} className={`${btn} bg-brass text-ink hover:bg-brass-bright`}>Use both on this token</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Who holds which houses, whose turn it is, and how many tokens each has finished (and how). */
export function NaijaPlayers({ s, names, over = false }: { s: NaijaState; names: string[]; over?: boolean }) {
  return (
    <ul className="space-y-1 text-xs" aria-label="Players">
      {names.map((n, seat) => {
        const mine = housesOf(s, seat);
        const all = mine.flatMap((h) => s.tokens[h]);
        const taken = all.filter((p) => p === TAKEN).length, home = all.filter((p) => p === HOME).length;
        const active = !over && s.turn === seat;
        return (
          <li key={seat} className={`flex items-center gap-2 rounded-lg border-l-4 px-2 py-1.5 ${active ? 'bg-raised' : ''}`} style={{ borderLeftColor: RING[seat] }}>
            <span className="flex gap-1" aria-hidden="true">{mine.map((h) => <span key={h} className="h-3 w-3 rounded-full" style={{ background: HEX[s.colours[h]] }} />)}</span>
            <span className={`min-w-0 flex-1 truncate ${active ? 'font-semibold text-bone' : 'text-bone-2'}`}>{n} <span className="text-muted">{naijaSide(names.length, seat)}</span>{active && <span className="ml-1 text-brass">to play</span>}</span>
            <span className="shrink-0 font-mono text-[10px] text-muted">{home + taken}/{all.length} done{taken > 0 && ` · ${taken} by capture`}</span>
          </li>
        );
      })}
    </ul>
  );
}

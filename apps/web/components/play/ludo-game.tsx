'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { ludo, die, movableTokens, ludoAbsolute, LUDO_SAFE, HOME, LAP, TAKEN, naijaSquare, tokenNo, type LudoState, type Colour } from '@kavren/engine';
import { PERSONALITIES, ludoCandidates, decide, type Decision } from '@kavren/circuits';
import { DecisionCard } from './decision-card';
import { useReportPlay } from '@/lib/league';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, GameOverPanel, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';
import { useRuleset } from '@/lib/rulesets';
import { RulesetPicker } from '../ruleset-picker';
import { NaijaGame } from './naija-game';

const roster = PERSONALITIES.filter((p) => p.game === 'ludo');
const S = 6; // svg units per cell (15 x 15 cells, viewBox 90)
export const HEX: Record<Colour, string> = { red: '#c8452f', green: '#2b7a5c', yellow: '#d4a24c', blue: '#3b6bb0' };
export const NAME: Record<Colour, string> = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };

// The 52 main-track cells (row, col), starting at Red's start square and running clockwise.
const PATH: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];
const HOME_COL: Record<Colour, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};
const YARD: Record<Colour, [number, number]> = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };
const CENTRE: Record<Colour, [number, number]> = { red: [40, 45], green: [45, 40], yellow: [50, 45], blue: [45, 50] };

function tokenXY(colour: Colour, progress: number, i: number): [number, number] {
  if (progress === -1 || progress === TAKEN) {
    const [x, y] = YARD[colour];
    return [x * S + 12.5 + (i % 2) * 11, y * S + 12.5 + Math.floor(i / 2) * 11];
  }
  if (progress === HOME) {
    const [x, y] = CENTRE[colour];
    return [x + ((i % 2) - 0.5) * 3, y + (Math.floor(i / 2) - 0.5) * 3];
  }
  const [r, c] = progress === LAP ? PATH[naijaSquare(colour, LAP)!] : progress <= 50 ? PATH[ludoAbsolute(colour, progress)!] : HOME_COL[colour][progress - 51];
  return [c * S + S / 2, r * S + S / 2];
}

/** Naija Ludo: who holds each house. `dim` greys the tokens of the player to act that cannot move. */
export interface Teams { owners: readonly number[]; names: string[]; rings: string[]; dim: boolean }

export function Board({ s, movable, onToken, selected = null, teams }: { s: Pick<LudoState, 'colours' | 'tokens' | 'turn' | 'rolls'>; movable: number[]; onToken: (t: number) => void; selected?: number | null; teams?: Teams }) {
  const c = 7.5 * S;
  // A token sent back to its yard flashes where it was hit.
  const prev = useRef(s);
  const [hits, setHits] = useState<{ x: number; y: number; colour: Colour; n: number }[]>([]);
  useEffect(() => {
    const before = prev.current;
    prev.current = s;
    if (before === s || before.colours.join() !== s.colours.join()) return;
    const found: { x: number; y: number; colour: Colour; n: number }[] = [];
    s.tokens.forEach((row, seat) =>
      row.forEach((p, i) => {
        const was = before.tokens[seat]?.[i];
        if ((p === -1 || (p === TAKEN && was !== TAKEN)) && was !== undefined && was >= 0 && was !== HOME) {
          const [x, y] = tokenXY(s.colours[seat], was, i);
          found.push({ x, y, colour: s.colours[seat], n: s.rolls * 10 + seat * 4 + i });
        }
      }),
    );
    if (found.length) setHits(found);
  }, [s]);
  useEffect(() => {
    if (!hits.length) return;
    const t = setTimeout(() => setHits([]), 900);
    return () => clearTimeout(t);
  }, [hits]);
  // Offset tokens that share a cell.
  const seen = new Map<string, number>();
  const tokens = s.colours.flatMap((colour, seat) =>
    s.tokens[seat].map((p, i) => {
      let [x, y] = tokenXY(colour, p, i);
      if (p >= 0 && p !== HOME && p !== TAKEN) {
        const k = `${Math.round(x)},${Math.round(y)}`;
        const n = seen.get(k) ?? 0;
        seen.set(k, n + 1);
        x += n * 1.3;
        y -= n * 1.3;
      }
      return { seat, colour, i, p, x, y };
    }),
  );
  return (
    <svg viewBox="0 0 90 90" className="aspect-square w-full rounded-[10px] ring-1 ring-black/40" role="img" aria-label="Ludo board">
      <rect width="90" height="90" fill="#1c211d" />
      {(Object.keys(YARD) as Colour[]).map((k) => {
        const [x, y] = YARD[k];
        const active = s.colours.includes(k);
        return (
          <g key={k} opacity={active ? 1 : 0.35}>
            <rect x={x * S + 0.5} y={y * S + 0.5} width={6 * S - 1} height={6 * S - 1} rx="3" fill={HEX[k]} />
            <rect x={x * S + 6} y={y * S + 6} width={6 * S - 12} height={6 * S - 12} rx="3" fill="#ece7dc" />
            {[0, 1, 2, 3].map((i) => (
              <circle key={i} cx={x * S + 12.5 + (i % 2) * 11} cy={y * S + 12.5 + Math.floor(i / 2) * 11} r="3.9" fill={HEX[k]} opacity=".18" />
            ))}
            {teams && active && (() => {
              const seat = teams.owners[s.colours.indexOf(k)];
              const turn = seat === s.turn;
              return (
                <>
                  <rect x={x * S + 1} y={y * S + 1} width={6 * S - 2} height={6 * S - 2} rx="2.6" fill="none" stroke={teams.rings[seat]} strokeWidth={turn ? 1.5 : 0.9} opacity={turn ? 1 : 0.75}>
                    {turn && <animate attributeName="opacity" values="1;.45;1" dur="1.6s" repeatCount="indefinite" />}
                  </rect>
                  <text x={x * S + 3 * S} y={y * S + 4.9} textAnchor="middle" fontSize="2.9" fontWeight="700" fill="#fff">{teams.names[seat].length > 16 ? `${teams.names[seat].slice(0, 15)}…` : teams.names[seat]}</text>
                </>
              );
            })()}
          </g>
        );
      })}
      {PATH.map(([r, col], idx) => {
        const start = (Object.entries({ red: 0, green: 13, yellow: 26, blue: 39 }) as [Colour, number][]).find(([, v]) => v === idx)?.[0];
        return (
          <g key={idx}>
            <rect x={col * S + 0.25} y={r * S + 0.25} width={S - 0.5} height={S - 0.5} rx="0.6" fill={start ? HEX[start] : '#ece7dc'} />
            {LUDO_SAFE.has(idx) && !start && <path d={star(col * S + S / 2, r * S + S / 2)} fill="#8f8d84" />}
          </g>
        );
      })}
      {(Object.keys(HOME_COL) as Colour[]).map((k) =>
        HOME_COL[k].map(([r, col]) => <rect key={`${k}${r}${col}`} x={col * S + 0.25} y={r * S + 0.25} width={S - 0.5} height={S - 0.5} rx="0.6" fill={HEX[k]} opacity=".9" />),
      )}
      <polygon points={`${6 * S},${6 * S} ${c},${c} ${6 * S},${9 * S}`} fill={HEX.red} />
      <polygon points={`${6 * S},${6 * S} ${c},${c} ${9 * S},${6 * S}`} fill={HEX.green} />
      <polygon points={`${9 * S},${6 * S} ${c},${c} ${9 * S},${9 * S}`} fill={HEX.yellow} />
      <polygon points={`${6 * S},${9 * S} ${c},${c} ${9 * S},${9 * S}`} fill={HEX.blue} />
      {tokens.map((t) => {
        const id = teams ? tokenNo(teams, t.seat, t.i) : t.i;
        const mine = (teams ? teams.owners[t.seat] : t.seat) === s.turn;
        const can = mine && movable.includes(id);
        if (t.p === TAKEN)
          return (
            <g key={`${t.seat}-${t.i}`} style={{ transition: 'transform 450ms ease', transform: `translate(${t.x}px, ${t.y}px)` }} role="img" aria-label={`${NAME[t.colour]} token ${t.i + 1}, home by capture`}>
              <circle r="3.3" fill="#d4a24c" />
              <path d="M-1.6 .1 L-.4 1.3 L1.8 -1.2" fill="none" stroke="#0b0d0c" strokeWidth=".9" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          );
        return (
          <g
            key={`${t.seat}-${t.i}`}
            role={can ? 'button' : undefined}
            tabIndex={can ? 0 : undefined}
            aria-label={can ? `Move ${NAME[t.colour]} token ${t.i + 1}` : undefined}
            onClick={can ? () => onToken(id) : undefined}
            onKeyDown={can ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToken(id); } } : undefined}
            opacity={teams?.dim && mine && !can && t.p !== HOME ? 0.35 : undefined}
            style={{ cursor: can ? 'pointer' : 'default', transition: 'transform 250ms ease', transform: `translate(${t.x}px, ${t.y}px)` }}
            className="outline-none [&:focus-visible>circle:first-child]:stroke-brass"
          >
            {can && <circle r="4.6" fill="none" stroke="#e6b964" strokeWidth=".9"><animate attributeName="r" values="4.2;5;4.2" dur="1.2s" repeatCount="indefinite" /></circle>}
            {can && selected === id && <circle r="4" fill="#e6b964" />}
            <circle cy=".5" r="2.9" fill="#0b0d0c" opacity=".3" />
            <circle r="2.9" fill={HEX[t.colour]} stroke="#0b0d0c" strokeOpacity=".45" strokeWidth=".5" />
            <circle r="1.2" fill="#ece7dc" opacity=".55" />
          </g>
        );
      })}
      {hits.map((h) => (
        <g key={h.n} transform={`translate(${h.x} ${h.y})`} pointerEvents="none">
          <circle r="3" fill="none" stroke={HEX[h.colour]} strokeWidth="1.2">
            <animate attributeName="r" values="3;9" dur=".85s" fill="freeze" />
            <animate attributeName="opacity" values="1;0" dur=".85s" fill="freeze" />
          </circle>
          <circle r="2.9" fill={HEX[h.colour]}>
            <animate attributeName="opacity" values=".9;0" dur=".6s" fill="freeze" />
          </circle>
        </g>
      ))}
    </svg>
  );
}

function star(x: number, y: number) {
  const pts = Array.from({ length: 10 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? 1.1 : 2.4;
    return `${(x + rr * Math.cos(a)).toFixed(2)},${(y + rr * Math.sin(a)).toFixed(2)}`;
  });
  return `M${pts.join('L')}Z`;
}

export function Die({ value, spin, small = false }: { value: number | null; spin?: number; small?: boolean }) {
  const pips: Record<number, [number, number][]> = {
    1: [[50, 50]], 2: [[30, 30], [70, 70]], 3: [[30, 30], [50, 50], [70, 70]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]], 5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]],
    6: [[30, 28], [70, 28], [30, 50], [70, 50], [30, 72], [70, 72]],
  };
  return (
    <svg key={spin} viewBox="0 0 100 100" className={`${small ? 'h-11 w-11' : 'h-14 w-14'} ${spin ? 'animate-[kv-roll_450ms_ease-out]' : ''}`} role="img" aria-label={value ? `Die shows ${value}` : 'Die not rolled'}>
      <rect x="6" y="6" width="88" height="88" rx="18" fill={value ? '#ece7dc' : '#262c27'} />
      {value && pips[value].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="8" fill="#0b0d0c" />)}
    </svg>
  );
}

export function LudoGame() {
  const [rules, setRules, ready] = useRuleset('ludo');
  const picker = <RulesetPicker game="ludo" value={rules} onChange={setRules} stack />;
  if (!ready) return <GameLayout title="Ludo" board={<div className="aspect-square w-full rounded-[10px] bg-surface ring-1 ring-line" />} side={null} />;
  return rules === 'naija' ? <NaijaGame picker={picker} /> : <ClassicLudo picker={picker} />;
}

function ClassicLudo({ picker }: { picker: React.ReactNode }) {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [players, setPlayers] = useState<2 | 4>(4);
  const [s, setS] = useState<LudoState>(() => ludo.init({ players: 4 }, 'pending'));
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const gen = useRef(0);

  const community = useCommunity('ludo');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && [...roster, ...community].some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const isCircuitSeat = (seat: number) => personality !== null && seat !== 0;
  const outcome = ludo.outcome(s);
  useReportPlay(personality, personality && outcome.over ? (!outcome.winners.length ? 'draw' : outcome.winners[0] === 0 ? 'win' : 'loss') : null, s.seed);
  const toAct = ludo.toAct(s);
  const movable = movableTokens(s);
  const humanTurn = toAct !== null && !isCircuitSeat(toAct);

  const reset = useCallback((n: 2 | 4 = players) => {
    gen.current++;
    setS(ludo.init({ players: n }, newSeed()));
    setDecision(null);
    setThinking(false);
    setShown(null);
  }, [players]);
  useEffect(() => reset(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Dice come from the match seed (engine rule), so the value shown is the one the engine will use.
  function roll() {
    setShown(die(s.seed, s.rolls));
    setS((cur) => ludo.apply(cur, { t: 'roll' }));
  }

  // Automatic steps: forced passes for everyone, and full turns for circuit seats.
  useEffect(() => {
    if (toAct === null || s.seed === 'pending') return;
    const my = gen.current;
    const legal = ludo.legalActions(s);
    const circuit = isCircuitSeat(toAct);
    if (legal[0].t === 'pass') {
      const t = setTimeout(() => gen.current === my && setS((cur) => ludo.apply(cur, { t: 'pass' })), 900);
      return () => clearTimeout(t);
    }
    if (!circuit) return;
    if (legal[0].t === 'roll') {
      const t = setTimeout(() => gen.current === my && roll(), 650);
      return () => clearTimeout(t);
    }
    if (legal.length === 1) {
      const t = setTimeout(() => gen.current === my && setS((cur) => ludo.apply(cur, legal[0])), 600);
      return () => clearTimeout(t);
    }
    setThinking(true);
    const t = setTimeout(() => {
      decide(personality!, ludoCandidates(s), s.seed, s.rolls, xLayerClient()).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        setThinking(false);
        setS((cur) => ludo.apply(cur, ludo.decode(d.action)));
      });
    }, 500);
    return () => clearTimeout(t);
  }, [s, toAct]); // eslint-disable-line react-hooks/exhaustive-deps

  const colour = toAct !== null ? s.colours[toAct] : null;
  let status: string;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    const w = s.colours[outcome.winners[0]];
    if (personality) [status, tone] = outcome.winners[0] === 0 ? ['You win', 'win'] : [`${NAME[w]} (${personality.name}) wins`, 'loss'];
    else [status, tone] = [`${NAME[w]} wins`, 'win'];
  } else if (colour) {
    const who = personality ? (toAct === 0 ? 'Your' : `${NAME[colour]}'s`) : `${NAME[colour]}'s`;
    status = `${who} turn`;
    tone = humanTurn ? 'turn' : 'neutral';
  } else status = '';

  const hint = outcome.over
    ? ''
    : s.roll === null
      ? humanTurn ? 'Roll the die.' : 'Rolling…'
      : movable.length === 0 ? 'No move with that roll.' : humanTurn ? 'Pick a token to move.' : '';

  return (
    <GameLayout
      title="Ludo"
      online="ludo"
      board={
        <div>
          <div className="relative">
            <Board s={s} movable={humanTurn ? movable : []} onToken={(t) => setS((cur) => ludo.apply(cur, { t: 'move', token: t }))} />
            {outcome.over && (
              <GameOverPanel
                title={personality ? (outcome.winners[0] === 0 ? 'You win' : `${NAME[s.colours[outcome.winners[0]]]} wins`) : `${NAME[s.colours[outcome.winners[0]]]} wins`}
                tone={personality ? (outcome.winners[0] === 0 ? 'win' : 'loss') : 'win'}
                reason={outcome.reason ?? 'all four tokens home'}
                onNew={() => reset()}
                online="ludo"
              />
            )}
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-2.5">
            <ul className="grid min-w-0 flex-1 grid-cols-2 gap-1.5" aria-label="Players">
              {s.colours.map((col, seat) => {
                const active = !outcome.over && toAct === seat;
                const home = s.tokens[seat].filter((p) => p === HOME).length;
                const who = personality ? (seat === 0 ? 'You' : personality.name) : NAME[col];
                return (
                  <li key={col} className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${active ? 'bg-raised ring-1 ring-brass' : ''}`}>
                    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ background: HEX[col] }} />
                    <span className={`min-w-0 flex-1 truncate ${active ? 'font-semibold text-bone' : 'text-bone-2'}`}>{who}<span className="sr-only">, {NAME[col]}{active ? ', to play' : ''}</span></span>
                    <span className="font-mono text-[10px] text-muted" title="Tokens home">{home}/4</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex shrink-0 flex-col items-center gap-1.5">
              <Die value={s.roll ?? shown} spin={shown === null ? 0 : s.rolls} small />
              <SmallButton primary disabled={!humanTurn || s.roll !== null || outcome.over} onClick={roll}>Roll</SmallButton>
            </div>
          </div>
        </div>
      }
      side={
        <>
          {picker}
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(); }} personalities={all} friendLabel="Friends on this device" />
          <div className="flex gap-2" role="group" aria-label="Number of players">
            {[2, 4].map((n) => (
              <SmallButton key={n} primary={players === n} onClick={() => { setPlayers(n as 2 | 4); reset(n as 2 | 4); }}>{n} players</SmallButton>
            ))}
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={tone}>{status}</StatusLine>
            <p className="mt-1 text-xs text-muted">{hint}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <SmallButton onClick={() => reset()}>New game</SmallButton>
            </div>
            <p className="mt-3 text-xs text-muted">{personality ? 'You play Red. Circuits play the other colours.' : 'Everyone plays on this device.'} A six leaves the yard and rolls again; so does a capture or bringing a token home.</p>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} />}
        </>
      }
    />
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { checkers, checkersMoves, encodeCheckersMove, sqName, isKing, checkersOwner, type CheckersState } from '@kavren/engine';
import { PERSONALITIES, checkersCandidates, decide, type Decision } from '@kavren/circuits';
import { DecisionCard } from './decision-card';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const roster = PERSONALITIES.filter((p) => p.game === 'checkers');
const SIDE = ['Red', 'White'];

function Man({ seat, king }: { seat: number; king: boolean }) {
  const top = seat === 0 ? '#c8452f' : '#ece7dc';
  const rim = seat === 0 ? '#8e2c1d' : '#b9b2a3';
  const ring = seat === 0 ? '#e0715d' : '#c9c3b6';
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <circle cx="50" cy="55" r="40" fill={rim} />
      <circle cx="50" cy="49" r="40" fill={top} />
      <circle cx="50" cy="49" r="27" fill="none" stroke={ring} strokeWidth="3" />
      {king && <path d="M30 58 L34 38 L43 49 L50 34 L57 49 L66 38 L70 58 Z" fill={seat === 0 ? '#f2d08a' : '#d4a24c'} stroke="#0b0d0c" strokeOpacity=".35" strokeWidth="2" strokeLinejoin="round" />}
    </svg>
  );
}

export function CheckersGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<CheckersState>(() => checkers.init({}, ''));
  const [sel, setSel] = useState<number | null>(null);
  const [lastPath, setLastPath] = useState<number[]>([]);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const gen = useRef(0);

  const community = useCommunity('checkers');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && community.some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const outcome = checkers.outcome(s);
  const toAct = checkers.toAct(s);
  const humanTurn = toAct !== null && (opp.kind === 'friend' || toAct === 0) && !thinking;
  const moves = useMemo(() => checkersMoves(s), [s]);
  const mustCapture = moves.some((m) => m.captures.length > 0);

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    setS(checkers.init({}, ''));
    setSel(null);
    setLastPath([]);
    setDecision(null);
    setThinking(false);
  }, []);
  useEffect(reset, [reset]);

  useEffect(() => {
    if (!personality || toAct !== 1 || !seed) return;
    const my = gen.current;
    setThinking(true);
    const t = setTimeout(() => {
      decide(personality, checkersCandidates(s), seed, s.history.length, xLayerClient()).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        const m = checkersMoves(s).find((x) => encodeCheckersMove(x) === d.action)!;
        setLastPath(m.path);
        setS((cur) => checkers.apply(cur, d.action));
        setThinking(false);
      });
    }, 450);
    return () => clearTimeout(t);
  }, [s, toAct, personality, seed]);

  function click(i: number) {
    if (!humanTurn) return;
    if (sel !== null) {
      const options = moves.filter((m) => m.path[0] === sel && m.path[m.path.length - 1] === i);
      if (options.length) {
        const m = options[0];
        setLastPath(m.path);
        setS((cur) => checkers.apply(cur, encodeCheckersMove(m)));
        setSel(null);
        return;
      }
    }
    setSel(moves.some((m) => m.path[0] === i) ? i : null);
  }

  const targets = new Set(sel !== null ? moves.filter((m) => m.path[0] === sel).map((m) => m.path[m.path.length - 1]) : []);
  const movable = new Set(humanTurn ? moves.map((m) => m.path[0]) : []);

  let status: string;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${SIDE[outcome.winners[0]]} wins`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? ['You win', 'win'] : [`${personality!.name} wins`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${SIDE[toAct!]} to move` : 'Your move';

  const board = (
    <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[10px] ring-1 ring-black/40" role="grid" aria-label="Checkers board">
      {s.board.map((cell, i) => {
        const r = Math.floor(i / 8), c = i % 8;
        const dark = (r + c) % 2 === 1;
        const seat = checkersOwner(cell);
        const isTarget = targets.has(i);
        const inLast = lastPath.includes(i);
        return (
          <button
            key={i}
            type="button"
            disabled={!dark}
            onClick={() => click(i)}
            aria-label={`${sqName(i)}${seat !== null ? `, ${SIDE[seat]} ${isKing(cell) ? 'king' : 'man'}` : ''}${isTarget ? ', legal destination' : ''}`}
            className="relative outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass disabled:cursor-default"
            style={{ background: dark ? 'var(--color-square-dark)' : 'var(--color-square-light)' }}
          >
            {(inLast || sel === i) && <span className="absolute inset-0" style={{ background: sel === i ? 'rgb(212 162 76 / .5)' : 'rgb(212 162 76 / .25)' }} />}
            {movable.has(i) && sel === null && mustCapture && <span className="absolute inset-[6%] rounded-full ring-2 ring-brass/80" />}
            {seat !== null && (
              <span className="absolute inset-[9%]"><Man seat={seat} king={isKing(cell)} /></span>
            )}
            {isTarget && <span className="pointer-events-none absolute left-1/2 top-1/2 h-[26%] w-[26%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass/80" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <GameLayout
      title="Checkers"
      online="checkers"
      board={board}
      side={
        <>
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(); }} personalities={all} />
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={tone}>{status}</StatusLine>
            <p className="mt-1 text-xs text-muted">
              {opp.kind === 'circuit' ? 'You play Red and move first.' : 'Red moves first. Pass the device after each move.'}
              {mustCapture && !outcome.over && humanTurn ? ' A capture is available, so you must take it.' : ''}
            </p>
            <div className="mt-4"><SmallButton primary onClick={reset}>New game</SmallButton></div>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} />}
        </>
      }
    />
  );
}

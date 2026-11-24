'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { checkers, checkersMoves, encodeCheckersMove, type CheckersState } from '@kavren/engine';
import { CheckersBoardInteractive, CHECKERS_SIDE as SIDE } from './boards';
import { PERSONALITIES, checkersCandidates, decide, type Decision } from '@kavren/circuits';
import { DecisionCard } from './decision-card';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const roster = PERSONALITIES.filter((p) => p.game === 'checkers');

export function CheckersGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<CheckersState>(() => checkers.init({}, ''));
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

  let status: string;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${SIDE[outcome.winners[0]]} wins`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? ['You win', 'win'] : [`${personality!.name} wins`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${SIDE[toAct!]} to move` : 'Your move';

  const board = (
    <CheckersBoardInteractive
      state={s}
      canMove={humanTurn}
      lastPath={lastPath}
      onMove={(action, path) => {
        setLastPath(path);
        setS((cur) => checkers.apply(cur, action));
      }}
    />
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

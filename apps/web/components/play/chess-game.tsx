'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { chess, chessBoard, type ChessState } from '@kavren/engine';
import { PERSONALITIES, chessCandidates, decide, type Decision } from '@kavren/circuits';
import { ChessBoardInteractive } from './boards';
import { DecisionCard } from './decision-card';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const roster = PERSONALITIES.filter((p) => p.game === 'chess');

export function ChessGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[0].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<ChessState>(() => chess.init({}, ''));
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const gen = useRef(0);

  const community = useCommunity('chess');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && community.some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const g = chessBoard(s);
  const outcome = chess.outcome(s);
  const toAct = chess.toAct(s);
  const humanTurn = toAct !== null && (opp.kind === 'friend' || toAct === 0) && !thinking;

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    setS(chess.init({}, ''));
    setDecision(null);
    setThinking(false);
  }, []);
  useEffect(reset, [reset]);

  // Circuit replies as Black.
  useEffect(() => {
    if (!personality || toAct !== 1 || !seed) return;
    const my = gen.current;
    setThinking(true);
    decide(personality, chessCandidates(s), seed, s.moves.length, xLayerClient()).then((d) => {
      if (gen.current !== my) return;
      setDecision(d);
      setS((cur) => chess.apply(cur, d.action));
      setThinking(false);
    });
  }, [s, toAct, personality, seed]);

  function play(uci: string) {
    setS((cur) => chess.apply(cur, uci));
  }

  let status: React.ReactNode;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${outcome.winners[0] === 0 ? 'White' : 'Black'} wins · ${outcome.reason}`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? ['You win · checkmate', 'win'] : [`${personality!.name} wins · checkmate`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${toAct === 0 ? 'White' : 'Black'} to move${g.inCheck() ? ' · check' : ''}` : `Your move${g.inCheck() ? ' · check' : ''}`;

  const board = <ChessBoardInteractive state={s} canMove={humanTurn} onMove={play} />;

  const moves = g.history();
  return (
    <GameLayout
      title="Chess"
      online="chess"
      board={board}
      side={
        <>
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(); }} personalities={all} />
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={tone}>{status}</StatusLine>
            <p className="mt-1 text-xs text-muted">{opp.kind === 'circuit' ? 'You play White.' : 'Pass the device after each move.'}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <SmallButton primary onClick={reset}>New game</SmallButton>
            </div>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} />}
          <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4" aria-label="Moves">
            <p className="eyebrow">Moves</p>
            <ol className="mt-3 grid max-h-48 grid-cols-[2rem_1fr_1fr] gap-x-2 gap-y-1 overflow-y-auto font-mono text-xs">
              {Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => (
                <li key={i} className="contents">
                  <span className="text-muted">{i + 1}.</span>
                  <span>{moves[2 * i]}</span>
                  <span>{moves[2 * i + 1] ?? ''}</span>
                </li>
              ))}
            </ol>
            {!moves.length && <p className="mt-2 text-xs text-muted">No moves yet.</p>}
          </section>
        </>
      }
    />
  );
}

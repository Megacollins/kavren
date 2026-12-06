'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { chess, chessBoard, type ChessState } from '@kavren/engine';
import { PERSONALITIES, chessCandidates, decide, type Decision } from '@kavren/circuits';
import { ChessBoardInteractive } from './boards';
import { DecisionCard } from './decision-card';
import { useReportPlay } from '@/lib/league';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, GameOverPanel, MoveStepper, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const roster = PERSONALITIES.filter((p) => p.game === 'chess');

export function ChessGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[0].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<ChessState>(() => chess.init({}, ''));
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  // null = live position; otherwise the number of plies shown while stepping back through the game.
  const [view, setView] = useState<number | null>(null);
  const gen = useRef(0);

  const community = useCommunity('chess');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && [...roster, ...community].some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const g = chessBoard(s);
  const outcome = chess.outcome(s);
  useReportPlay(personality, personality && outcome.over ? (!outcome.winners.length ? 'draw' : outcome.winners[0] === 0 ? 'win' : 'loss') : null, seed);
  const toAct = chess.toAct(s);
  const humanTurn = toAct !== null && (opp.kind === 'friend' || toAct === 0) && !thinking;

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    setS(chess.init({}, ''));
    setDecision(null);
    setThinking(false);
    setView(null);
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
    setView(null);
    setS((cur) => chess.apply(cur, uci));
  }
  const shown = useMemo(() => (view === null ? s : s.moves.slice(0, view).reduce((st, m) => chess.apply(st, m), chess.init({}, ''))), [s, view]);

  let status: React.ReactNode;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${outcome.winners[0] === 0 ? 'White' : 'Black'} wins · ${outcome.reason}`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? [`You win · ${outcome.reason}`, 'win'] : [`${personality!.name} wins · ${outcome.reason}`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${toAct === 0 ? 'White' : 'Black'} to move${g.inCheck() ? ' · check' : ''}` : `Your move${g.inCheck() ? ' · check' : ''}`;

  const result = !outcome.over
    ? null
    : !outcome.winners.length
      ? { title: 'Draw', tone: 'neutral' as const }
      : opp.kind === 'friend'
        ? { title: `${outcome.winners[0] === 0 ? 'White' : 'Black'} wins`, tone: 'win' as const }
        : outcome.winners[0] === 0
          ? { title: 'You win', tone: 'win' as const }
          : { title: `${personality!.name} wins`, tone: 'loss' as const };

  const board = (
    <div className="relative">
      <ChessBoardInteractive state={shown} canMove={humanTurn && view === null} onMove={play} />
      {result && view === null && (
        <GameOverPanel title={result.title} tone={result.tone} reason={outcome.reason ?? ""} moves={s.moves.length} onNew={reset} onReview={() => setView(s.moves.length - 1)} online="chess" />
      )}
    </div>
  );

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
                  {[2 * i, 2 * i + 1].map((k) =>
                    moves[k] ? (
                      <button key={k} type="button" onClick={() => setView(k + 1 === moves.length ? null : k + 1)} aria-current={(view ?? moves.length) === k + 1 ? 'step' : undefined} className={`rounded px-1 text-left hover:bg-raised ${(view ?? moves.length) === k + 1 ? 'bg-raised text-brass' : ''}`}>
                        {moves[k]}
                      </button>
                    ) : <span key={k} />,
                  )}
                </li>
              ))}
            </ol>
            {!moves.length && <p className="mt-2 text-xs text-muted">No moves yet.</p>}
            {moves.length > 0 && <MoveStepper total={moves.length} view={view} onView={setView} />}
          </section>
        </>
      }
    />
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { chess, chessBoard, type ChessState } from '@kavren/engine';
import { PERSONALITIES, chessCandidates, decide, type Decision } from '@kavren/circuits';
import { Piece } from '../chess-pieces';
import { DecisionCard } from './decision-card';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const FILES = 'abcdefgh';
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const roster = PERSONALITIES.filter((p) => p.game === 'chess');

export function ChessGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[0].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<ChessState>(() => chess.init({}, ''));
  const [sel, setSel] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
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
  const legal = useMemo(() => chess.legalActions(s), [s]);
  const last = s.moves[s.moves.length - 1];

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    setS(chess.init({}, ''));
    setSel(null);
    setPromo(null);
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
    setSel(null);
    setPromo(null);
  }

  function click(sq: string) {
    if (!humanTurn) return;
    if (sel) {
      const options = legal.filter((m) => m.startsWith(sel + sq));
      if (options.length === 1) return play(options[0]);
      if (options.length > 1) return setPromo({ from: sel, to: sq });
    }
    const piece = g.get(sq as never);
    setSel(piece && piece.color === g.turn() ? sq : null);
  }

  const targets = new Set(sel ? legal.filter((m) => m.startsWith(sel)).map((m) => m.slice(2, 4)) : []);
  const rows = g.board();

  let status: React.ReactNode;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${outcome.winners[0] === 0 ? 'White' : 'Black'} wins · ${outcome.reason}`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? ['You win · checkmate', 'win'] : [`${personality!.name} wins · checkmate`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${toAct === 0 ? 'White' : 'Black'} to move${g.inCheck() ? ' · check' : ''}` : `Your move${g.inCheck() ? ' · check' : ''}`;

  const board = (
    <div className="relative">
      <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[10px] ring-1 ring-black/40" role="grid" aria-label="Chess board">
        {rows.map((row, r) =>
          row.map((p, f) => {
            const sq = FILES[f] + (8 - r);
            const dark = (r + f) % 2 === 1;
            const isSel = sel === sq;
            const isLast = last && (last.slice(0, 2) === sq || last.slice(2, 4) === sq);
            const isTarget = targets.has(sq);
            return (
              <button
                key={sq}
                type="button"
                onClick={() => click(sq)}
                aria-label={`${sq}${p ? `, ${p.color === 'w' ? 'white' : 'black'} ${NAMES[p.type]}` : ''}${isTarget ? ', legal move' : ''}`}
                className="relative outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass"
                style={{ background: dark ? 'var(--color-square-dark)' : 'var(--color-square-light)' }}
              >
                {(isLast || isSel) && <span className="absolute inset-0" style={{ background: isSel ? 'rgb(212 162 76 / .55)' : 'rgb(212 162 76 / .35)' }} />}
                {f === 0 && <span className="absolute left-[3px] top-[1px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>{8 - r}</span>}
                {r === 7 && <span className="absolute bottom-[1px] right-[3px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>{FILES[f]}</span>}
                {p && (
                  <span className="absolute inset-[3%]">
                    <Piece code={p.color === 'w' ? p.type.toUpperCase() : p.type} />
                  </span>
                )}
                {isTarget && (
                  <span
                    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={p ? { width: '86%', height: '86%', border: '4px solid rgb(11 13 12 / .35)' } : { width: '28%', height: '28%', background: 'rgb(11 13 12 / .35)' }}
                  />
                )}
              </button>
            );
          }),
        )}
      </div>
      {promo && (
        <div className="absolute inset-0 grid place-items-center bg-ink/70" role="dialog" aria-label="Choose promotion">
          <div className="flex gap-2 rounded-[var(--radius-card)] border border-line bg-surface p-3">
            {['q', 'r', 'b', 'n'].map((k) => (
              <button key={k} type="button" aria-label={NAMES[k]} onClick={() => play(promo.from + promo.to + k)} className="h-16 w-16 rounded-lg bg-raised p-1 hover:bg-line">
                <Piece code={g.turn() === 'w' ? k.toUpperCase() : k} />
              </button>
            ))}
          </div>
        </div>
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

'use client';

// Interactive boards shared by local and online play. They render a state and report moves;
// they never decide whose turn it is or apply anything themselves.

import { useEffect, useMemo, useRef, useState } from 'react';
import { chess, chessBoard, isKing, checkersOwner, type ChessState, type CheckersMove, type CheckersState, type DraughtsState } from '@kavren/engine';
import { boardRules } from '@/lib/rulesets';
import { Piece } from '../chess-pieces';

const FILES = 'abcdefgh';
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function ChessBoardInteractive({ state, canMove, onMove, flip = false }: { state: ChessState; canMove: boolean; onMove: (uci: string) => void; flip?: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  // A new position (opponent replied, new game) clears any half-made selection.
  useEffect(() => {
    setSel(null);
    setPromo(null);
  }, [state]);
  const g = chessBoard(state);
  const legal = useMemo(() => (canMove ? chess.legalActions(state) : []), [state, canMove]);
  const last = state.moves[state.moves.length - 1];
  const targets = new Set(sel ? legal.filter((m) => m.startsWith(sel)).map((m) => m.slice(2, 4)) : []);
  const rows = g.board();
  // The king of the side to move, when it stands in check.
  const checked = g.inCheck() ? (() => { for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const q = rows[r][f]; if (q && q.type === 'k' && q.color === g.turn()) return FILES[f] + (8 - r); } return null; })() : null;
  const order = [...Array(8).keys()];
  const rs = flip ? [...order].reverse() : order;
  const fs = flip ? [...order].reverse() : order;

  function play(uci: string) {
    setSel(null);
    setPromo(null);
    onMove(uci);
  }
  function click(sq: string) {
    if (!canMove) return;
    if (sel) {
      const options = legal.filter((m) => m.startsWith(sel + sq));
      if (options.length === 1) return play(options[0]);
      if (options.length > 1) return setPromo({ from: sel, to: sq });
    }
    const piece = g.get(sq as never);
    setSel(piece && piece.color === g.turn() ? sq : null);
  }

  return (
    <div className="relative">
      <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[10px] ring-1 ring-black/40" role="grid" aria-label="Chess board">
        {rs.map((r) =>
          fs.map((f) => {
            const p = rows[r][f];
            const sq = FILES[f] + (8 - r);
            const dark = (r + f) % 2 === 1;
            const isSel = sel === sq;
            const isLast = last && (last.slice(0, 2) === sq || last.slice(2, 4) === sq);
            const isTarget = targets.has(sq);
            const isChecked = checked === sq;
            const edgeRank = flip ? f === 7 : f === 0;
            const edgeFile = flip ? r === 0 : r === 7;
            return (
              <button
                key={sq}
                type="button"
                onClick={() => click(sq)}
                aria-label={`${sq}${p ? `, ${p.color === 'w' ? 'white' : 'black'} ${NAMES[p.type]}` : ''}${isChecked ? ', in check' : ''}${isTarget ? ', legal move' : ''}`}
                className="relative outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass"
                style={{ background: dark ? 'var(--color-square-dark)' : 'var(--color-square-light)' }}
              >
                {(isLast || isSel) && <span className="absolute inset-0" style={{ background: isSel ? 'rgb(212 162 76 / .55)' : 'rgb(212 162 76 / .35)' }} />}
                {isChecked && <span className="absolute inset-0" style={{ background: 'radial-gradient(circle, rgb(220 70 50 / .9) 0%, rgb(220 70 50 / .55) 45%, transparent 75%)' }} />}
                {edgeRank && <span className="absolute left-[3px] top-[1px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>{8 - r}</span>}
                {edgeFile && <span className="absolute bottom-[1px] right-[3px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>{FILES[f]}</span>}
                {p && <span className="absolute inset-[3%]"><Piece code={p.color === 'w' ? p.type.toUpperCase() : p.type} /></span>}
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
}

const PAINT = {
  red: { top: '#c8452f', rim: '#8e2c1d', ring: '#e0715d', crown: '#f2d08a' },
  white: { top: '#ece7dc', rim: '#b9b2a3', ring: '#c9c3b6', crown: '#d4a24c' },
  black: { top: '#262b27', rim: '#0b0d0c', ring: '#5b645c', crown: '#e6b964' },
};

/** Red and white on the 8x8 board; white (moving first) and black on the 10x10 one. */
export function Man({ seat, king, international = false }: { seat: number; king: boolean; international?: boolean }) {
  const { top, rim, ring, crown } = PAINT[international ? (seat === 0 ? 'white' : 'black') : seat === 0 ? 'red' : 'white'];
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <circle cx="50" cy="55" r="40" fill={rim} />
      <circle cx="50" cy="49" r="40" fill={top} />
      <circle cx="50" cy="49" r="27" fill="none" stroke={ring} strokeWidth="3" />
      {king && <path d="M30 58 L34 38 L43 49 L50 34 L57 49 L66 38 L70 58 Z" fill={crown} stroke="#0b0d0c" strokeOpacity=".35" strokeWidth="2" strokeLinejoin="round" />}
    </svg>
  );
}

export function CheckersBoardInteractive({ state, canMove, onMove, lastPath = [], flip = false }: { state: CheckersState | DraughtsState; canMove: boolean; onMove: (action: string, path: number[]) => void; lastPath?: number[]; flip?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  // Captures that start and end on the same squares but take different pieces: the player picks the route.
  const [routes, setRoutes] = useState<CheckersMove[]>([]);
  const { size, side, encode, square } = boardRules(state);
  const international = size === 10;
  const moves = useMemo(() => (canMove ? boardRules(state).moves() : []), [state, canMove]);
  useEffect(() => { setSel(null); setRoutes([]); }, [state]);
  // Brief effects for the move that just happened: captured pieces fade out, a new king pops.
  const prev = useRef(state);
  const [fx, setFx] = useState<{ captured: { i: number; seat: number; king: boolean }[]; crowned: number | null; n: number }>({ captured: [], crowned: null, n: 0 });
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (before === state || lastPath.length < 2) return;
    const from = lastPath[0], to = lastPath[lastPath.length - 1];
    const mover = checkersOwner(state.board[to]);
    if (mover === null) return;
    const captured: { i: number; seat: number; king: boolean }[] = [];
    if (before.board.length !== state.board.length) return;
    for (let i = 0; i < state.board.length; i++) {
      const o = checkersOwner(before.board[i]);
      if (o !== null && o !== mover && state.board[i] === 0) captured.push({ i, seat: o, king: isKing(before.board[i]) });
    }
    const crowned = isKing(state.board[to]) && !isKing(before.board[from]) ? to : null;
    if (!captured.length && crowned === null) return;
    setFx((f) => ({ captured, crowned, n: f.n + 1 }));
  }, [state, lastPath]);
  useEffect(() => {
    if (!fx.n) return;
    const t = setTimeout(() => setFx((f) => ({ ...f, captured: [], crowned: null })), 900);
    return () => clearTimeout(t);
  }, [fx.n]);
  const pos = (i: number) => {
    const d = flip ? size * size - 1 - i : i;
    return [(d % size) + 0.5, Math.floor(d / size) + 0.5];
  };
  const mustCapture = moves.some((m) => m.captures.length > 0);
  const end = (m: CheckersMove) => m.path[m.path.length - 1];
  // While choosing a route, offer the stops that tell the remaining routes apart.
  const forksOf = (list: CheckersMove[]) => new Set(list.flatMap((m) => m.path.slice(1, -1)).filter((i) => !list.every((m) => m.path.slice(1, -1).includes(i))));
  const forks = forksOf(routes);
  const targets = routes.length ? forks : new Set(sel !== null ? moves.filter((m) => m.path[0] === sel).map(end) : []);
  const preview = sel === null ? [] : (routes.length ? routes : moves.filter((m) => m.path[0] === sel)).filter((m) => m.captures.length > 1).slice(0, 6);
  const movable = new Set(moves.map((m) => m.path[0]));
  const cells = [...Array(size * size).keys()];

  function click(i: number) {
    if (!canMove) return;
    const play = (m: CheckersMove) => {
      setSel(null);
      setRoutes([]);
      onMove(encode(m), m.path);
    };
    if (routes.length && forks.has(i)) {
      const left = routes.filter((m) => m.path.slice(1, -1).includes(i));
      return forksOf(left).size ? setRoutes(left) : play(left[0]);
    }
    if (sel !== null && !routes.length) {
      const hits = moves.filter((x) => x.path[0] === sel && end(x) === i);
      if (hits.length) return forksOf(hits).size ? setRoutes(hits) : play(hits[0]);
    }
    setRoutes([]);
    setSel(movable.has(i) ? i : null);
  }

  return (
    <div className="relative">
    <div className="grid aspect-square w-full overflow-hidden rounded-[10px] ring-1 ring-black/40" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${size}, minmax(0, 1fr))` }} role="grid" aria-label={international ? 'Draughts board' : 'Checkers board'}>
      {(flip ? [...cells].reverse() : cells).map((i) => {
        const cell = state.board[i];
        const r = Math.floor(i / size), c = i % size;
        const dark = (r + c) % 2 === 1;
        const seat = checkersOwner(cell);
        const isTarget = targets.has(i);
        return (
          <button
            key={i}
            type="button"
            disabled={!dark}
            onClick={() => click(i)}
            aria-label={`${dark ? square(i) : ''}${seat !== null ? `, ${side[seat]} ${isKing(cell) ? 'king' : 'man'}` : ''}${isTarget ? ', legal destination' : ''}`.trim() || undefined}
            className="relative outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass disabled:cursor-default"
            style={{ background: dark ? 'var(--color-square-dark)' : 'var(--color-square-light)' }}
          >
            {(lastPath.includes(i) || sel === i) && <span className="absolute inset-0" style={{ background: sel === i ? 'rgb(212 162 76 / .5)' : 'rgb(212 162 76 / .25)' }} />}
            {movable.has(i) && sel === null && mustCapture && <span className="absolute inset-[6%] rounded-full ring-2 ring-brass/80" />}
            {seat !== null && <span key={fx.crowned === i ? `c${fx.n}` : 'p'} className={`absolute inset-[9%] ${fx.crowned === i ? 'animate-[kv-crown_700ms_ease-out]' : ''}`}><Man seat={seat} king={isKing(cell)} international={international} /></span>}
            {fx.captured.filter((c) => c.i === i).map((c) => (
              <span key={`x${fx.n}`} aria-hidden="true" className="pointer-events-none absolute inset-[9%] animate-[kv-capture_850ms_ease-in_forwards]"><Man seat={c.seat} king={c.king} international={international} /></span>
            ))}
            {isTarget && <span className="pointer-events-none absolute left-1/2 top-1/2 h-[26%] w-[26%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass/80" />}
          </button>
        );
      })}
    </div>
    {preview.length > 0 && (
      <svg viewBox={`0 0 ${size} ${size}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        {preview.map((m) => <polyline key={encode(m)} points={m.path.map((i) => pos(i).join(',')).join(' ')} fill="none" stroke="#e6b964" strokeOpacity=".75" strokeWidth=".08" strokeLinecap="round" strokeLinejoin="round" />)}
      </svg>
    )}
    {routes.length > 0 && <p role="status" className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-ink/90 px-3 py-1 text-xs text-brass">Two ways to capture: tap a marked square on your route.</p>}
    {sel === null && lastPath.length > 1 && (
      // The path of the last move, so multi-jumps read at a glance.
      <svg viewBox={`0 0 ${size} ${size}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <polyline points={lastPath.map((i) => pos(i).join(',')).join(' ')} fill="none" stroke="rgb(212 162 76)" strokeOpacity=".85" strokeWidth=".09" strokeLinecap="round" strokeLinejoin="round" strokeDasharray=".22 .14" />
        {lastPath.slice(1, -1).map((i) => <circle key={i} cx={pos(i)[0]} cy={pos(i)[1]} r=".1" fill="rgb(212 162 76)" />)}
        <circle cx={pos(lastPath[lastPath.length - 1])[0]} cy={pos(lastPath[lastPath.length - 1])[1]} r=".16" fill="none" stroke="rgb(212 162 76)" strokeWidth=".06" />
      </svg>
    )}
    </div>
  );
}

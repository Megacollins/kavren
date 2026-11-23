// English draughts (checkers), 8x8.
// - Pieces stand on dark squares (row + col odd; a1 is dark). Row 0 is the top (rank 8).
// - Seat 0 = Red, starts on rows 5-7 (bottom) and moves first, upward. Seat 1 = White, rows 0-2.
// - Men move and capture diagonally forward one square; kings both ways, one square (no flying kings).
// - Capturing is mandatory, and a capture sequence must be completed; any sequence may be chosen.
// - A man reaching the far row is crowned and the move ends there.
// - A player with no legal move loses. Draw: threefold repetition, or 80 plies with no capture and no man move.
// An action is the full path of one turn: "c3-d4" or "c3xe5xg7".

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';

export type Cell = 0 | 1 | 2 | 3 | 4; // empty, red man, red king, white man, white king
export interface CheckersState {
  readonly board: readonly Cell[]; // 64 cells, index = row * 8 + col
  readonly turn: Seat;
  readonly quiet: number; // plies since the last capture or man move
  readonly history: readonly string[]; // position keys, for repetition
}

export interface CheckersMove {
  path: number[]; // cell indices, start first
  captures: number[]; // captured cell indices
}

const FILES = 'abcdefgh';
export const sqName = (i: number) => FILES[i % 8] + (8 - Math.floor(i / 8));
export const sqIndex = (n: string) => {
  const c = FILES.indexOf(n[0]);
  const r = 8 - Number(n.slice(1));
  if (c < 0 || r < 0 || r > 7 || Number.isNaN(r)) throw new Error(`bad square ${n}`);
  return r * 8 + c;
};

export const owner = (c: Cell): Seat | null => (c === 1 || c === 2 ? 0 : c === 3 || c === 4 ? 1 : null);
export const isKing = (c: Cell) => c === 2 || c === 4;

function key(board: readonly Cell[], turn: Seat) {
  return board.join('') + turn;
}

function dirs(c: Cell): [number, number][] {
  if (isKing(c)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return owner(c) === 0 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}

const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

function jumps(board: Cell[], from: number, piece: Cell, captured: number[]): CheckersMove[] {
  const r = Math.floor(from / 8);
  const c = from % 8;
  const out: CheckersMove[] = [];
  for (const [dr, dc] of dirs(piece)) {
    const mr = r + dr, mc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
    if (!inside(lr, lc)) continue;
    const mid = mr * 8 + mc, land = lr * 8 + lc;
    const victim = board[mid];
    if (owner(victim) === null || owner(victim) === owner(piece) || captured.includes(mid) || board[land] !== 0) continue;
    const crowned = !isKing(piece) && (lr === 0 || lr === 7);
    // Move the piece for the continuation search; captured pieces stay on the board until the
    // move ends (they cannot be jumped twice: `captured` blocks that).
    const next = board.slice();
    next[from] = 0;
    next[land] = piece;
    const further = crowned ? [] : jumps(next, land, piece, [...captured, mid]);
    if (further.length === 0) out.push({ path: [from, land], captures: [mid] });
    for (const f of further) out.push({ path: [from, ...f.path], captures: [mid, ...f.captures] });
  }
  return out;
}

export function movesOf(s: CheckersState): CheckersMove[] {
  const board = s.board as Cell[];
  const caps: CheckersMove[] = [];
  const steps: CheckersMove[] = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (owner(p) !== s.turn) continue;
    caps.push(...jumps(board, i, p, []));
    if (caps.length) continue;
    const r = Math.floor(i / 8), c = i % 8;
    for (const [dr, dc] of dirs(p)) {
      const nr = r + dr, nc = c + dc;
      if (inside(nr, nc) && board[nr * 8 + nc] === 0) steps.push({ path: [i, nr * 8 + nc], captures: [] });
    }
  }
  return caps.length ? caps : steps;
}

export function encodeMove(m: CheckersMove) {
  return m.path.map(sqName).join(m.captures.length ? 'x' : '-');
}

function start(): Cell[] {
  const b: Cell[] = Array(64).fill(0);
  for (let i = 0; i < 64; i++) {
    const r = Math.floor(i / 8), c = i % 8;
    if ((r + c) % 2 === 1) b[i] = r < 3 ? 3 : r > 4 ? 1 : 0;
  }
  return b;
}

export const checkers: GameEngine<CheckersState, string> = {
  id: 'checkers',
  seats: { min: 2, max: 2 },
  init: () => {
    const board = start();
    return { board, turn: 0, quiet: 0, history: [key(board, 0)] };
  },
  toAct: (s) => (checkers.outcome(s).over ? null : s.turn),
  legalActions: (s) => movesOf(s).map(encodeMove).sort(),
  apply: (s, text) => {
    if (checkers.outcome(s).over) throw new IllegalAction(text, 'game is over');
    const m = movesOf(s).find((x) => encodeMove(x) === text);
    if (!m) throw new IllegalAction(text, 'not a legal move');
    const board = s.board.slice() as Cell[];
    const from = m.path[0], to = m.path[m.path.length - 1];
    let piece = board[from];
    const wasMan = !isKing(piece);
    board[from] = 0;
    for (const x of m.captures) board[x] = 0;
    const row = Math.floor(to / 8);
    if (piece === 1 && row === 0) piece = 2;
    if (piece === 3 && row === 7) piece = 4;
    board[to] = piece;
    const turn: Seat = s.turn === 0 ? 1 : 0;
    const quiet = m.captures.length || wasMan ? 0 : s.quiet + 1;
    return { board, turn, quiet, history: [...s.history, key(board, turn)] };
  },
  outcome: (s): Outcome => {
    if (movesOf(s).length === 0) return { over: true, winners: [s.turn === 0 ? 1 : 0], reason: 'no legal moves' };
    const k = s.history[s.history.length - 1];
    if (s.history.filter((h) => h === k).length >= 3) return { over: true, winners: [], reason: 'threefold repetition' };
    if (s.quiet >= 80) return { over: true, winners: [], reason: '40-move rule' };
    return { over: false, winners: [] };
  },
  encode: (a) => a,
  decode: (t) => {
    if (!/^[a-h][1-8]([-x][a-h][1-8])+$/.test(t)) throw new IllegalAction(t, 'not a checkers move');
    return t;
  },
};

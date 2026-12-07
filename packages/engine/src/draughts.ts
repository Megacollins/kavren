// Draughts on 10x10, with the differences between traditions as switches (DraughtsRules).
// Common to all: the 50 dark squares, numbered 1-50 from the top left; 20 pieces each; seat 0 = White, 31-50 at the
// bottom, moves first; men step one square forward; flying kings move and capture any distance and land on any free
// square beyond; capturing is mandatory and goes on until no capture is left; no piece is jumped twice, and captured
// pieces leave the board when the move ends. A player with no pieces or no legal move loses.
//
// Nigerian Draft (open to players):
// - Any capture may be chosen; there is no obligation to take the most.
// - A man that reaches the far row is crowned there, even in the middle of a capture, and the move ends.
// - Options: men capture backward (rated: yes); a player left with one piece loses (rated: no).
// - Draws: the same position three times, or 25 moves each with only kings moving and no capture.
//
// International draughts (kept for later, not offered to players) follows the FMJD's Annex 1, 2024 edition; article
// numbers are in brackets. The largest capture is compulsory [4.13], a man is crowned only if its move ends on the far
// row [3.5, 4.15], and endgames against a lone king are limited: three pieces including a king, 16 moves each, not reset
// by a capture, or 5 each while the lone king holds the long diagonal [6.3]; one or two pieces including a king, 5 each
// [6.4]. [6.3] does not say what happens if the lone king leaves the diagonal; here that count of 5 starts again.
//
// An action is the full path in square numbers: "32-28", or "28x19x10" for a capture.

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';
import { isKing, owner, type Cell, type CheckersMove } from './checkers.ts';

export interface DraughtsRules {
  maxCapture: boolean; // must take the most pieces
  crownInPassing: boolean; // reaching the far row during a capture crowns the man and ends the move
  menCaptureBackward: boolean;
  onePieceLoses: boolean;
  loneKingLimits: boolean;
}
export const INTERNATIONAL: DraughtsRules = { maxCapture: true, crownInPassing: false, menCaptureBackward: true, onePieceLoses: false, loneKingLimits: true };
export type DraftOptions = Pick<DraughtsRules, 'menCaptureBackward' | 'onePieceLoses'>;
export const DRAFT_RATED: DraftOptions = { menCaptureBackward: true, onePieceLoses: false };
export const draftOptions = (raw?: Partial<DraftOptions> | null): DraftOptions => ({
  menCaptureBackward: typeof raw?.menCaptureBackward === 'boolean' ? raw.menCaptureBackward : DRAFT_RATED.menCaptureBackward,
  onePieceLoses: typeof raw?.onePieceLoses === 'boolean' ? raw.onePieceLoses : DRAFT_RATED.onePieceLoses,
});
const nigerianRules = (o?: Partial<DraftOptions> | null): DraughtsRules => ({ maxCapture: false, crownInPassing: true, loneKingLimits: false, ...draftOptions(o) });

export type DraughtsId = 'nigerian' | 'international';
export interface DraughtsState {
  readonly ruleset: DraughtsId;
  readonly rules: DraughtsRules;
  readonly board: readonly Cell[]; // 100 cells, index = row * 10 + col; 1/2 White man/king, 3/4 Black
  readonly turn: Seat;
  readonly quiet: number; // plies since the last capture or man move
  readonly history: readonly string[];
  /** Counting down a lone-king endgame: plies played since it arose, and while the lone king holds the long diagonal. */
  readonly endgame: { kind: 'three' | 'two'; plies: number; diagonal: number | null } | null;
}

const N = 10;
const DIRS: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const at = (r: number, c: number) => (r >= 0 && r < N && c >= 0 && c < N ? r * N + c : -1);

/** Official square number (1-50) of a dark cell, and back. */
export const squareNo = (i: number) => Math.floor(i / N) * 5 + Math.floor((i % N) / 2) + 1;
export const cellOf = (n: number) => {
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error(`bad square ${n}`);
  const r = Math.floor((n - 1) / 5);
  return r * N + ((n - 1) % 5) * 2 + (r % 2 === 0 ? 1 : 0);
};

const key = (board: readonly Cell[], turn: Seat) => board.join('') + turn;

function captures(board: readonly Cell[], from: number, piece: Cell, rules: DraughtsRules): CheckersMove[] {
  const side = owner(piece)!;
  const free = (i: number) => i >= 0 && (board[i] === 0 || i === from); // the moving piece has left its square
  const taken: number[] = [];
  const path: number[] = [from];
  const dirs = isKing(piece) || rules.menCaptureBackward ? DIRS : DIRS.filter(([d]) => d === (side === 0 ? -1 : 1));
  const farRow = isKing(piece) || !rules.crownInPassing ? -1 : side === 0 ? 0 : N - 1;
  let best = 1;
  let out: CheckersMove[] = [];
  const walk = (pos: number) => {
    const r = Math.floor(pos / N), c = pos % N;
    let more = false;
    const crowned = taken.length > 0 && r === farRow; // the man becomes a king here and stops
    for (const [dr, dc] of crowned ? [] : dirs) {
      let k = 1;
      if (isKing(piece)) while (free(at(r + dr * k, c + dc * k))) k++;
      const victim = at(r + dr * k, c + dc * k);
      if (victim < 0 || victim === from || owner(board[victim]) !== (side === 0 ? 1 : 0) || taken.includes(victim)) continue;
      for (let j = k + 1; ; j++) {
        const land = at(r + dr * j, c + dc * j);
        if (!free(land)) break;
        more = true;
        taken.push(victim);
        path.push(land);
        walk(land);
        path.pop();
        taken.pop();
        if (!isKing(piece)) break;
      }
    }
    if (more || taken.length < (rules.maxCapture ? best : 1)) return;
    if (rules.maxCapture && taken.length > best) {
      best = taken.length;
      out = [];
    }
    out.push({ path: path.slice(), captures: taken.slice() });
  };
  walk(from);
  return out;
}

export const encodeDraughts = (m: CheckersMove) => m.path.map(squareNo).join(m.captures.length ? 'x' : '-');

const cache = new WeakMap<readonly Cell[], Map<string, CheckersMove[]>>();

/** Legal moves. Two routes that take the same pieces between the same squares are one move. */
export function draughtsMoves(s: { board: readonly Cell[]; turn: Seat; rules: DraughtsRules }): CheckersMove[] {
  const id = `${s.turn}${s.rules.maxCapture}${s.rules.crownInPassing}${s.rules.menCaptureBackward}`;
  const known = cache.get(s.board) ?? new Map<string, CheckersMove[]>();
  if (known.has(id)) return known.get(id)!;
  let caps: CheckersMove[] = [];
  const steps: CheckersMove[] = [];
  for (let i = 0; i < N * N; i++) {
    const p = s.board[i];
    if (owner(p) !== s.turn) continue;
    caps.push(...captures(s.board, i, p, s.rules));
    const r = Math.floor(i / N), c = i % N;
    for (const [dr, dc] of isKing(p) ? DIRS : DIRS.filter(([d]) => d === (s.turn === 0 ? -1 : 1)))
      for (let k = 1; ; k++) {
        const to = at(r + dr * k, c + dc * k);
        if (to < 0 || s.board[to] !== 0) break;
        steps.push({ path: [i, to], captures: [] });
        if (!isKing(p)) break;
      }
  }
  const most = s.rules.maxCapture ? caps.reduce((n, m) => Math.max(n, m.captures.length), 0) : 0;
  const seen = new Set<string>();
  caps = caps.filter((m) => {
    if (m.captures.length < most) return false;
    const k = `${m.path[0]}>${m.path[m.path.length - 1]}:${[...m.captures].sort((a, b) => a - b)}`;
    return !seen.has(k) && !!seen.add(k);
  });
  const moves = caps.length ? caps : steps;
  known.set(id, moves);
  cache.set(s.board, known);
  return moves;
}

/** The board after a legal move. */
export function afterDraughts(board: readonly Cell[], m: CheckersMove): Cell[] {
  const b = board.slice() as Cell[];
  const from = m.path[0], to = m.path[m.path.length - 1];
  const piece = b[from];
  b[from] = 0;
  for (const x of m.captures) b[x] = 0;
  const row = Math.floor(to / N);
  b[to] = piece === 1 && row === 0 ? 2 : piece === 3 && row === N - 1 ? 4 : piece;
  return b;
}

function loneKing(board: readonly Cell[]): { kind: 'three' | 'two'; onDiagonal: boolean } | null {
  const side = [0, 1].map((seat) => board.flatMap((p, i) => (owner(p) === seat ? [{ p, i }] : [])));
  for (const [a, b] of [[0, 1], [1, 0]]) {
    const lone = side[a], other = side[b];
    if (lone.length !== 1 || !isKing(lone[0].p) || other.length < 1 || other.length > 3 || !other.some((x) => isKing(x.p))) continue;
    return { kind: other.length === 3 ? 'three' : 'two', onDiagonal: Math.floor(lone[0].i / N) + (lone[0].i % N) === N - 1 };
  }
  return null;
}

function countEndgame(board: readonly Cell[], was: DraughtsState['endgame']): DraughtsState['endgame'] {
  const e = loneKing(board);
  if (!e) return null;
  const kind = was?.kind ?? e.kind; // a capture during the 16 moves does not change the limit [6.3]
  const held = e.kind === 'three' && e.onDiagonal;
  return { kind, plies: was ? was.plies + 1 : 0, diagonal: held ? (was?.diagonal ?? -1) + 1 : null };
}

function start(): Cell[] {
  const b: Cell[] = Array(N * N).fill(0);
  for (let n = 1; n <= 20; n++) b[cellOf(n)] = 3;
  for (let n = 31; n <= 50; n++) b[cellOf(n)] = 1;
  return b;
}

/** A state from a position, for tests and puzzles: lists of square numbers. */
export function draughtsPosition(p: { white?: number[]; whiteKings?: number[]; black?: number[]; blackKings?: number[]; turn?: Seat }, ruleset: DraughtsId = 'international', options?: Partial<DraftOptions>): DraughtsState {
  const board: Cell[] = Array(N * N).fill(0);
  for (const [list, cell] of [[p.white, 1], [p.whiteKings, 2], [p.black, 3], [p.blackKings, 4]] as [number[] | undefined, Cell][]) for (const n of list ?? []) board[cellOf(n)] = cell;
  const turn = p.turn ?? 0;
  const rules = ruleset === 'nigerian' ? nigerianRules(options) : INTERNATIONAL;
  return { ruleset, rules, board, turn, quiet: 0, history: [key(board, turn)], endgame: rules.loneKingLimits ? countEndgame(board, null) : null };
}

export interface DraughtsConfig {
  ruleset?: DraughtsId;
  rules?: Partial<DraftOptions>;
}

function make(ruleset: DraughtsId): GameEngine<DraughtsState, string, DraughtsConfig> {
  const e: GameEngine<DraughtsState, string, DraughtsConfig> = {
    id: 'checkers',
    seats: { min: 2, max: 2 },
    init: (config) => {
      const board = start();
      return { ruleset, rules: ruleset === 'nigerian' ? nigerianRules(config?.rules) : INTERNATIONAL, board, turn: 0, quiet: 0, history: [key(board, 0)], endgame: null };
    },
    toAct: (s) => (e.outcome(s).over ? null : s.turn),
    legalActions: (s) => draughtsMoves(s).map(encodeDraughts).sort(),
    apply: (s, text) => {
      if (e.outcome(s).over) throw new IllegalAction(text, 'game is over');
      const m = draughtsMoves(s).find((x) => encodeDraughts(x) === text);
      if (!m) throw new IllegalAction(text, 'not a legal move');
      const wasMan = !isKing(s.board[m.path[0]]);
      const board = afterDraughts(s.board, m);
      const turn: Seat = s.turn === 0 ? 1 : 0;
      return {
        ...s, board, turn,
        quiet: m.captures.length || wasMan ? 0 : s.quiet + 1,
        history: [...s.history, key(board, turn)],
        endgame: s.rules.loneKingLimits ? countEndgame(board, s.endgame) : null,
      };
    },
    outcome: (s): Outcome => {
      const other: Seat = s.turn === 0 ? 1 : 0;
      const left = s.board.filter((p) => owner(p) === s.turn).length;
      if (left === 0) return { over: true, winners: [other], reason: 'all pieces captured' };
      if (s.rules.onePieceLoses && left === 1) return { over: true, winners: [other], reason: 'reduced to one piece' };
      if (draughtsMoves(s).length === 0) return { over: true, winners: [other], reason: 'no legal moves' };
      const k = s.history[s.history.length - 1];
      if (s.history.filter((h) => h === k).length >= 3) return { over: true, winners: [], reason: 'threefold repetition' };
      if (s.quiet >= 50) return { over: true, winners: [], reason: '25 king moves each' };
      const g = s.endgame;
      if (g && g.diagonal !== null && g.diagonal >= 10) return { over: true, winners: [], reason: 'lone king held the long diagonal' };
      if (g && g.plies >= (g.kind === 'three' ? 32 : 10)) return { over: true, winners: [], reason: g.kind === 'three' ? '16 moves each against a lone king' : '5 moves each against a lone king' };
      return { over: false, winners: [] };
    },
    encode: (a) => a,
    decode: (t) => {
      if (!/^([1-9]|[1-4]\d|50)(-([1-9]|[1-4]\d|50)|(x([1-9]|[1-4]\d|50))+)$/.test(t)) throw new IllegalAction(t, 'not a draughts move');
      return t;
    },
  };
  return e;
}

export const nigerianDraft = make('nigerian');
/** International draughts: complete and tested, but not offered to players yet. */
export const draughts = make('international');

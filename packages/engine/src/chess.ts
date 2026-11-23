// Chess rules via chess.js (full FIDE rules: castling, en passant, promotion, check, mate,
// stalemate, threefold repetition, fifty-move rule, insufficient material).
// The state is the move list from a start position, so repetition history is always exact.

import { Chess, type Move } from 'chess.js';
import { IllegalAction, type GameEngine, type Outcome } from './core.ts';

export interface ChessState {
  readonly start: string; // FEN
  readonly moves: readonly string[]; // UCI, e.g. e2e4, e7e8q
}

export interface ChessConfig {
  start?: string;
}

export const STANDARD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// chess.js instances are rebuilt from the move list; cache one per state object.
const cache = new WeakMap<ChessState, Chess>();
export function board(s: ChessState): Chess {
  let g = cache.get(s);
  if (!g) {
    g = new Chess(s.start);
    for (const m of s.moves) g.move(fromUci(m));
    cache.set(s, g);
  }
  return g;
}

const fromUci = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.length > 4 ? u[4] : undefined });
export const toUci = (m: Move) => m.from + m.to + (m.promotion ?? '');

export const chess: GameEngine<ChessState, string, ChessConfig> = {
  id: 'chess',
  seats: { min: 2, max: 2 },
  init: (config) => {
    const start = config.start ?? STANDARD_START;
    new Chess(start); // validates the FEN (throws on a bad one)
    return { start, moves: [] };
  },
  toAct: (s) => (board(s).isGameOver() ? null : board(s).turn() === 'w' ? 0 : 1),
  legalActions: (s) =>
    board(s)
      .moves({ verbose: true })
      .map(toUci)
      .sort(),
  apply: (s, uci) => {
    const g = board(s);
    if (g.isGameOver()) throw new IllegalAction(uci, 'game is over');
    if (!g.moves({ verbose: true }).some((m) => toUci(m) === uci)) throw new IllegalAction(uci, 'not a legal move');
    return { start: s.start, moves: [...s.moves, uci] };
  },
  outcome: (s): Outcome => {
    const g = board(s);
    if (g.isCheckmate()) return { over: true, winners: [g.turn() === 'w' ? 1 : 0], reason: 'checkmate' };
    if (g.isStalemate()) return { over: true, winners: [], reason: 'stalemate' };
    if (g.isThreefoldRepetition()) return { over: true, winners: [], reason: 'threefold repetition' };
    if (g.isInsufficientMaterial()) return { over: true, winners: [], reason: 'insufficient material' };
    if (g.isDraw()) return { over: true, winners: [], reason: 'fifty-move rule' };
    return { over: false, winners: [] };
  },
  encode: (a) => a,
  decode: (t) => {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t)) throw new IllegalAction(t, 'not UCI');
    return t;
  },
};

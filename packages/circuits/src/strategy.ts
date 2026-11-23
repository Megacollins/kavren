// Strategies: how a circuit opponent sees each game.
// For every legal action the engine lists, a feature function returns 8 bits. A personality is a
// set of 8 weights; the compiler turns it into a NAND circuit that scores those bits. The highest
// score wins, ties broken by sha256(seed:ply). Same position, same circuit -> same move.
//
// Feature layouts are versioned: a circuit taped out with one layout must always be fed that layout.

import { Chess, type Move, type Square } from 'chess.js';
import {
  chessBoard, toUci, checkersMoves, encodeCheckersMove, checkersOwner, isKing,
  movableTokens, ludoAbsolute, LUDO_SAFE, HOME,
  type ChessState, type CheckersState, type LudoState, type Cell, type GameId,
} from '@kavren/engine';
import type { Scorer } from './compiler.ts';

export interface Candidate {
  action: string; // engine-encoded action
  label: string; // human-readable
  features: number[]; // 8 bits
}

// ---------------- chess, layout v0 (used by on-chain circuits #1 and #2) ----------------
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export const CHESS_V0 = ['capture', 'goodTrade', 'check', 'hangs', 'promotion', 'center', 'develop', 'mate'];

function chessFeaturesV0(fen: string, m: Move): number[] {
  const g = new Chess(fen);
  g.move(m.san);
  const me = m.color;
  const them = me === 'w' ? 'b' : 'w';
  const to = m.to as Square;
  const myVal = VALUE[m.promotion ?? m.piece];
  let hangs = 0;
  const attackers = g.attackers(to, them);
  if (attackers.length) {
    const defended = g.attackers(to, me).length > 0;
    const cheapest = Math.min(...attackers.map((sq) => VALUE[g.get(sq)!.type]));
    if (!defended || cheapest < myVal) hangs = 1;
  }
  const back = me === 'w' ? '1' : '8';
  const develop = m.isKingsideCastle() || m.isQueensideCastle() || ((m.piece === 'n' || m.piece === 'b') && m.from[1] === back) ? 1 : 0;
  return [
    m.captured ? 1 : 0,
    m.captured && VALUE[m.captured] >= VALUE[m.piece] ? 1 : 0,
    g.inCheck() ? 1 : 0,
    hangs,
    m.promotion ? 1 : 0,
    CENTER.has(to) ? 1 : 0,
    develop,
    g.isCheckmate() ? 1 : 0,
  ];
}

export function chessCandidates(s: ChessState): Candidate[] {
  const g = chessBoard(s);
  const fen = g.fen();
  return g
    .moves({ verbose: true })
    .map((m) => ({ action: toUci(m), label: m.san, features: chessFeaturesV0(fen, m) }))
    .sort((a, b) => (a.action < b.action ? -1 : a.action > b.action ? 1 : 0));
}

// ---------------- checkers, layout v1 ----------------
export const CHECKERS_V1 = ['capture', 'multiCapture', 'crowns', 'allowsCapture', 'breaksBackRow', 'centre', 'kingMove', 'edge'];

export function checkersCandidates(s: CheckersState): Candidate[] {
  return checkersMoves(s)
    .map((m) => {
      const from = m.path[0];
      const to = m.path[m.path.length - 1];
      const piece = s.board[from] as Cell;
      const row = Math.floor(to / 8);
      const col = to % 8;
      const crowns = !isKing(piece) && (row === 0 || row === 7) ? 1 : 0;
      // Does the opponent have a capture after this move?
      const board = s.board.slice() as Cell[];
      board[from] = 0;
      for (const x of m.captures) board[x] = 0;
      board[to] = crowns ? ((piece + 1) as Cell) : piece;
      const after: CheckersState = { board, turn: s.turn === 0 ? 1 : 0, quiet: 0, history: [] };
      const allows = checkersMoves(after).some((x) => x.captures.length > 0) ? 1 : 0;
      const backRow = s.turn === 0 ? 7 : 0;
      return {
        action: encodeCheckersMove(m),
        label: encodeCheckersMove(m),
        features: [
          m.captures.length > 0 ? 1 : 0,
          m.captures.length > 1 ? 1 : 0,
          crowns,
          allows,
          !isKing(piece) && Math.floor(from / 8) === backRow ? 1 : 0,
          row >= 2 && row <= 5 && col >= 2 && col <= 5 ? 1 : 0,
          isKing(piece) ? 1 : 0,
          col === 0 || col === 7 ? 1 : 0,
        ],
      };
    })
    .sort((a, b) => (a.action < b.action ? -1 : 1));
}

// ---------------- ludo, layout v1 ----------------
export const LUDO_V1 = ['leavesYard', 'captures', 'landsSafe', 'finishes', 'entersHomeColumn', 'threatenedAfter', 'escapesThreat', 'leadToken'];

/** Is an opponent token 1-6 squares behind absolute square `sq` (so it could land there next roll)? */
function threatened(s: LudoState, seat: number, sq: number | null): boolean {
  if (sq === null || LUDO_SAFE.has(sq)) return false;
  return s.colours.some((c, other) =>
    other !== seat &&
    s.tokens[other].some((p) => {
      const a = ludoAbsolute(c, p);
      if (a === null) return false;
      const d = (sq - a + 52) % 52;
      return d >= 1 && d <= 6;
    }),
  );
}

export function ludoCandidates(s: LudoState): Candidate[] {
  const seat = s.turn;
  const colour = s.colours[seat];
  const mine = s.tokens[seat];
  const lead = Math.max(...mine.filter((p) => p < HOME));
  return movableTokens(s).map((t) => {
    const from = mine[t];
    const to = from === -1 ? 0 : from + s.roll!;
    const sq = ludoAbsolute(colour, to);
    const captures = sq !== null && !LUDO_SAFE.has(sq) && s.colours.some((c, o) => o !== seat && s.tokens[o].some((p) => ludoAbsolute(c, p) === sq));
    return {
      action: `m${t}`,
      label: `token ${t + 1}`,
      features: [
        from === -1 ? 1 : 0,
        captures ? 1 : 0,
        sq !== null && LUDO_SAFE.has(sq) ? 1 : 0,
        to === HOME ? 1 : 0,
        from <= 50 && to > 50 ? 1 : 0,
        threatened(s, seat, sq) ? 1 : 0,
        threatened(s, seat, ludoAbsolute(colour, from)) ? 1 : 0,
        from === lead && from >= 0 ? 1 : 0,
      ],
    };
  });
}

// ---------------- personalities ----------------
export interface Personality {
  key: string;
  name: string;
  game: GameId;
  blurb: string;
  scorer: Scorer;
  /** Set only for circuits actually taped out on X Layer. */
  onchain?: { circuits: `0x${string}`; id: bigint; tx: string };
}

const KAVREN = '0x78e0e9f8898161792b34118c966a5674c3960f49' as const;

export const PERSONALITIES: Personality[] = [
  {
    key: 'chess-aggressor', name: 'Aggressor', game: 'chess',
    blurb: 'Takes material and gives check, even at some risk.',
    scorer: { features: CHESS_V0, weights: [6, 5, 7, -4, 8, 2, 1, 15] },
    onchain: { circuits: KAVREN, id: 1n, tx: '0xfb3d8d8f87524722e08ddba19067dde0f5a53ee4200817e6b412d0e8496b68c5' },
  },
  {
    key: 'chess-guardian', name: 'Guardian', game: 'chess',
    blurb: 'Avoids leaving pieces where they can be taken.',
    scorer: { features: CHESS_V0, weights: [3, 6, 2, -12, 8, 3, 5, 15] },
    onchain: { circuits: KAVREN, id: 2n, tx: '0xbafa89cb19bb89d0df9cb303c9cc3d4cbb00920aa6f9061d3ad96fbfd8611187' },
  },
  {
    key: 'checkers-aggressor', name: 'Aggressor', game: 'checkers',
    blurb: 'Hunts captures and kings, accepts trades.',
    scorer: { features: CHECKERS_V1, weights: [6, 6, 5, -3, -1, 3, 2, 0] },
  },
  {
    key: 'checkers-guardian', name: 'Guardian', game: 'checkers',
    blurb: 'Keeps its back row and never offers a free capture.',
    scorer: { features: CHECKERS_V1, weights: [5, 5, 4, -12, -5, 1, 1, 3] },
  },
  {
    key: 'checkers-balanced', name: 'Balanced', game: 'checkers',
    blurb: 'Even-handed: takes what is offered, avoids what is not.',
    scorer: { features: CHECKERS_V1, weights: [6, 5, 5, -7, -3, 2, 1, 1] },
  },
  {
    key: 'ludo-aggressor', name: 'Aggressor', game: 'ludo',
    blurb: 'Chases and captures whenever it can.',
    scorer: { features: LUDO_V1, weights: [4, 12, 2, 6, 3, -2, 3, 1] },
  },
  {
    key: 'ludo-guardian', name: 'Guardian', game: 'ludo',
    blurb: 'Parks on safe squares and runs from danger.',
    scorer: { features: LUDO_V1, weights: [3, 6, 6, 8, 5, -9, 7, 0] },
  },
  {
    key: 'ludo-balanced', name: 'Balanced', game: 'ludo',
    blurb: 'Steady progress with an eye on safety.',
    scorer: { features: LUDO_V1, weights: [5, 9, 4, 7, 4, -5, 5, 1] },
  },
];

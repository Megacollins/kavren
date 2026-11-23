// Chess: legal candidates from chess.js, an 8-bit feature vector per candidate, and the
// personalities that a circuit turns into a score. The circuit picks; the rules engine only
// lists legal moves and describes them.

import { Chess, type Move, type Square } from 'chess.js';
import { createHash } from 'node:crypto';
import type { Scorer } from './compiler.ts';

export const FEATURES = [
  'capture', //        0: the move captures something
  'goodTrade', //      1: captures a piece worth at least as much as the mover
  'check', //          2: gives check
  'hangs', //          3: after the move the piece can be taken by a cheaper piece, or taken while undefended
  'promotion', //      4: promotes
  'center', //         5: lands on the central 4x4
  'develop', //        6: knight/bishop leaves its back rank, or castles
  'mate', //           7: delivers checkmate
] as const;

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export function features(game: Chess, m: Move): number[] {
  const g = new Chess(game.fen());
  g.move(m.san);
  const me = m.color;
  const them = me === 'w' ? 'b' : 'w';
  const to = m.to as Square;
  const capVal = m.captured ? VALUE[m.captured] : 0;
  const myVal = VALUE[m.promotion ?? m.piece];

  let hangs = 0;
  const attackers = g.attackers(to, them);
  if (attackers.length) {
    const defended = g.attackers(to, me).length > 0;
    const cheapest = Math.min(...attackers.map((sq) => VALUE[g.get(sq)!.type]));
    if (!defended || cheapest < myVal) hangs = 1;
  }
  const backRank = me === 'w' ? '1' : '8';
  const develop =
    m.isKingsideCastle() || m.isQueensideCastle() || ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank) ? 1 : 0;

  return [
    m.captured ? 1 : 0,
    m.captured && capVal >= VALUE[m.piece] ? 1 : 0,
    g.inCheck() ? 1 : 0,
    hangs,
    m.promotion ? 1 : 0,
    CENTER.has(to) ? 1 : 0,
    develop,
    g.isCheckmate() ? 1 : 0,
  ];
}

// Personalities. Each one is a different weighting, so each compiles to a different netlist.
// Order matches FEATURES.
export const PERSONALITIES: Record<string, Scorer> = {
  Aggressor: { features: [...FEATURES], weights: [6, 5, 7, -4, 8, 2, 1, 15] },
  Guardian: { features: [...FEATURES], weights: [3, 6, 2, -12, 8, 3, 5, 15] },
};

/** Deterministic tie-break: among the best-scoring moves, pick by hash(seed, ply). Replayable. */
export function pickIndex(scores: number[], seed: string, ply: number): { best: number; tied: number[] } {
  const top = Math.max(...scores);
  const tied = scores.flatMap((s, i) => (s === top ? [i] : []));
  const h = createHash('sha256').update(`${seed}:${ply}`).digest();
  return { best: tied[h.readUInt32BE(0) % tied.length], tied };
}

/** Candidates in a fixed order (by UCI string) so decisions are replayable from the FEN alone. */
export function candidates(game: Chess): Move[] {
  return game.moves({ verbose: true }).sort((a, b) => (a.lan < b.lan ? -1 : a.lan > b.lan ? 1 : 0));
}

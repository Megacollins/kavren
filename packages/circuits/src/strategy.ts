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
import { draughtsMoves, encodeDraughts, afterDraughts, naijaPlans, naijaSquare, naijaDone, housesOf, tokenAt, encodeNaija, LAP, type DraughtsState, type NaijaState } from '@kavren/engine';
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

/** The same eight bits on the 10x10 board: the centre is the middle 4x4, the edge the outer columns. */
export function draughtsCandidates(s: DraughtsState): Candidate[] {
  const other = s.turn === 0 ? 1 : 0;
  return draughtsMoves(s)
    .map((m) => {
      const from = m.path[0], to = m.path[m.path.length - 1];
      const row = Math.floor(to / 10), col = to % 10;
      const king = isKing(s.board[from] as Cell);
      const board = afterDraughts(s.board, m);
      const name = encodeDraughts(m);
      return {
        action: name,
        label: name,
        features: [
          m.captures.length > 0 ? 1 : 0,
          m.captures.length > 1 ? 1 : 0,
          !king && isKing(board[to]) ? 1 : 0,
          draughtsMoves({ board, turn: other, rules: s.rules }).some((x) => x.captures.length > 0) ? 1 : 0,
          !king && Math.floor(from / 10) === (s.turn === 0 ? 9 : 0) ? 1 : 0,
          row >= 3 && row <= 6 && col >= 3 && col <= 6 ? 1 : 0,
          king ? 1 : 0,
          col === 0 || col === 9 ? 1 : 0,
        ],
      };
    })
    .sort((a, b) => (a.action < b.action ? -1 : 1));
}

export function checkersCandidates(s: CheckersState | DraughtsState): Candidate[] {
  if ('ruleset' in s) return draughtsCandidates(s);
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

/**
 * Naija Ludo: one candidate per whole turn (which die goes to which of the player's tokens, across both houses when they
 * hold two). The candidates come from the engine's own legal moves, and are played back one die at a time (planActions).
 * A bit is set when any part of the turn earns it, so each still fits the circuit's single input: two captures read
 * the same as one. A capture finishes the token, so it sets both the capture and the finish bit.
 * Turns that end in the same position are one candidate.
 */
export function naijaCandidates(s: NaijaState): Candidate[] {
  const ahead = (p: number) => (p === LAP ? 51 : p);
  const lead = Math.max(...housesOf(s, s.turn).flatMap((h) => s.tokens[h]).filter((p) => !naijaDone(p)).map(ahead));
  const sq = (h: number, p: number) => naijaSquare(s.colours[h], p);
  /** A rival 1-6 squares behind could land on it; safe squares and blockades protect. */
  const danger = (tokens: NaijaState['tokens'], h: number, p: number) => {
    const here = sq(h, p);
    if (here === null || LUDO_SAFE.has(here)) return false;
    if (s.rules.blockades && tokens[h].filter((x) => sq(h, x) === here).length > 1) return false;
    return tokens.some((row, o) => s.owners[o] !== s.turn && row.some((x) => {
      const a = sq(o, x);
      const d = a === null ? 0 : (here - a + 52) % 52;
      return d >= 1 && d <= 6;
    }));
  };
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const p of naijaPlans(s)) {
    const k = JSON.stringify([p.after.tokens, p.after.kills]);
    if (seen.has(k)) continue;
    seen.add(k);
    const moved = [...new Set(p.moves.map((m) => m.token))].map((t) => {
      const { house, token } = tokenAt(s, s.turn, t);
      return { house, from: s.tokens[house][token], to: p.after.tokens[house][token] };
    });
    const any = (f: (m: (typeof moved)[number]) => boolean) => (moved.some(f) ? 1 : 0);
    const two = housesOf(s, s.turn).length > 1;
    out.push({
      action: p.moves.map(encodeNaija).join(''),
      label: p.moves.map((m) => { const t = tokenAt(s, s.turn, m.token); return `${s.dice![m.die]} → ${two ? s.colours[t.house] : 'token'} ${t.token + 1}`; }).join(', '),
      features: [
        any((m) => m.from === -1),
        p.captures ? 1 : 0,
        any((m) => sq(m.house, m.to) !== null && LUDO_SAFE.has(sq(m.house, m.to)!)),
        any((m) => naijaDone(m.to)),
        any((m) => m.to > 50 && m.to <= HOME && (m.from === -1 || sq(m.house, m.from) !== null)),
        any((m) => danger(p.after.tokens, m.house, m.to)),
        any((m) => danger(s.tokens, m.house, m.from)),
        any((m) => m.from >= 0 && ahead(m.from) === lead),
      ],
    });
  }
  return out;
}

export function ludoCandidates(s: LudoState | NaijaState): Candidate[] {
  if ('ruleset' in s) return naijaCandidates(s);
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
    onchain: { circuits: KAVREN, id: 3n, tx: '0x768724f87804b54b6de57e853b4315763bc6d87b9d868db151a5029d97162757' },
  },
  {
    key: 'checkers-guardian', name: 'Guardian', game: 'checkers',
    blurb: 'Keeps its back row and never offers a free capture.',
    scorer: { features: CHECKERS_V1, weights: [5, 5, 4, -12, -5, 1, 1, 3] },
    onchain: { circuits: KAVREN, id: 4n, tx: '0x35ef8e128a2c0ff6ded0bc23755684f99fcf52a223288a7cbd383ea2d442f582' },
  },
  {
    key: 'checkers-balanced', name: 'Balanced', game: 'checkers',
    blurb: 'Even-handed: takes what is offered, avoids what is not.',
    scorer: { features: CHECKERS_V1, weights: [6, 5, 5, -7, -3, 2, 1, 1] },
    onchain: { circuits: KAVREN, id: 5n, tx: '0x0a2cebe27c5a3ce55c01383a6472f301c0f26b2805b4a410bb76483fe8f6ff1d' },
  },
  {
    key: 'ludo-aggressor', name: 'Aggressor', game: 'ludo',
    blurb: 'Chases and captures whenever it can.',
    scorer: { features: LUDO_V1, weights: [4, 12, 2, 6, 3, -2, 3, 1] },
    onchain: { circuits: KAVREN, id: 6n, tx: '0xf6bbb093bb54dc0916e41fb200db5cd609aacc8f00c6873ee17628ad95d3f118' },
  },
  {
    key: 'ludo-guardian', name: 'Guardian', game: 'ludo',
    blurb: 'Parks on safe squares and runs from danger.',
    scorer: { features: LUDO_V1, weights: [3, 6, 6, 8, 5, -9, 7, 0] },
    onchain: { circuits: KAVREN, id: 7n, tx: '0x6abe0a76f15541bc40769e1e8093553ac84537aff1abfbdc17e5d994d4da5e77' },
  },
  {
    key: 'ludo-balanced', name: 'Balanced', game: 'ludo',
    blurb: 'Steady progress with an eye on safety.',
    scorer: { features: LUDO_V1, weights: [5, 9, 4, 7, 4, -5, 5, 1] },
    onchain: { circuits: KAVREN, id: 8n, tx: '0xfa94338a7c7f3c2a0a2ff2f20392afb58b4698815072b822b8b72d101d16eac4' },
  },
];

// ---------------- pool, layout v1 ----------------
// Candidates are geometric shot ideas (ghost-ball aiming at each pocket for each legal target, plus
// a soft safety on each target). Features describe the geometry; they never peek at the physics
// result, so a circuit chooses like a player reading the table, not like an oracle.
import { poolTargets, canPlace as poolCanPlace, encodePool, TABLE, BALL_R, POCKETS, HEAD_STRING_X, type PoolState, type Ball } from '@kavren/engine';

export const POOL_V1 = ['clearPath', 'easyCut', 'mediumCut', 'shortPot', 'firm', 'eightBall', 'longShot', 'safety'];

function segClear(ax: number, ay: number, bx: number, by: number, balls: readonly Ball[], skip: number[]) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy || 1e-12;
  return balls.every((b) => {
    if (!b.on || skip.includes(b.n)) return true;
    let t = ((b.x - ax) * dx + (b.y - ay) * dy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + t * dx - b.x, py = ay + t * dy - b.y;
    return px * px + py * py >= 4 * BALL_R * BALL_R * 0.98;
  });
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function poolCandidates(s: PoolState): Candidate[] {
  const balls = s.balls;
  const out: Candidate[] = [];
  if (!s.broken) {
    const apex = balls.find((b) => b.n === 1)!;
    const place = { x: HEAD_STRING_X - 0.1, y: TABLE.W / 2 + 0.03 };
    const text = encodePool({ place, shot: { dx: apex.x - place.x, dy: apex.y - place.y, power: 1, side: 0, vert: 0.1 } });
    return [{ action: text, label: 'break', features: [1, 0, 0, 0, 1, 0, 0, 0] }];
  }
  const targets = poolTargets(s);
  const cue0 = balls.find((b) => b.n === 0)!;
  for (const t of targets) {
    const T = balls.find((b) => b.n === t)!;
    POCKETS.forEach(([px, py], pi) => {
      const ex = px - T.x, ey = py - T.y;
      const d2 = Math.sqrt(ex * ex + ey * ey);
      const nx = ex / d2, ny = ey / d2;
      const side = pi === 1 || pi === 4;
      if (side && Math.abs(ny) < 0.55) return; // too shallow for a side pocket
      const gx = T.x - 2 * BALL_R * nx, gy = T.y - 2 * BALL_R * ny;
      let cx = cue0.x, cy = cue0.y;
      let place: { x: number; y: number } | null = null;
      if (s.ballInHand) {
        // Put the cue ball behind the ghost ball for a straight shot.
        const spot = [0.3, 0.22, 0.15].map((k) => ({ x: gx - k * nx, y: gy - k * ny })).find((p) => poolCanPlace(balls, p.x, p.y));
        if (!spot) return;
        place = spot;
        cx = spot.x; cy = spot.y;
      }
      const ax = gx - cx, ay = gy - cy;
      const d1 = Math.sqrt(ax * ax + ay * ay);
      if (d1 < 1e-6) return;
      const cos = (ax * nx + ay * ny) / d1;
      if (cos < 0.12) return;
      const clear = segClear(cx, cy, gx, gy, balls, [0, t]) && segClear(T.x, T.y, px, py, balls, [0, t]) ? 1 : 0;
      const need = (d1 + d2 / cos) * 0.2 + 0.14;
      for (const firm of [0, 1]) {
        const power = clamp(firm ? need * 1.5 : need, 0.12, firm ? 0.95 : 0.7);
        const vert = cos > 0.95 ? -0.25 : 0; // a touch of draw on straight shots to avoid following in
        out.push({
          action: encodePool({ place, shot: { dx: ax, dy: ay, power, side: 0, vert } }),
          label: `${t} → ${['top-left', 'top-side', 'top-right', 'bottom-left', 'bottom-side', 'bottom-right'][pi]}${firm ? ' (firm)' : ''}`,
          features: [clear, cos > 0.87 ? 1 : 0, cos > 0.5 ? 1 : 0, d2 < 0.5 ? 1 : 0, firm, t === 8 ? 1 : 0, d1 > 1.4 ? 1 : 0, 0],
        });
      }
    });
    // Safety: roll softly into the target so a cushion is reached and nothing is left easy.
    let sx = cue0.x, sy = cue0.y, place: { x: number; y: number } | null = null;
    if (s.ballInHand) {
      const spot = [0.25, 0.35].map((k) => ({ x: T.x - k, y: T.y })).find((p) => poolCanPlace(balls, p.x, p.y));
      if (!spot) continue;
      place = spot; sx = spot.x; sy = spot.y;
    }
    const clearSafe = segClear(sx, sy, T.x, T.y, balls, [0, t]) ? 1 : 0;
    out.push({
      action: encodePool({ place, shot: { dx: T.x - sx, dy: T.y - sy, power: 0.3, side: 0, vert: 0 } }),
      label: `${t} safety`,
      features: [clearSafe, 0, 0, 0, 0, t === 8 ? 1 : 0, 0, 1],
    });
  }
  return out.sort((a, b) => (a.action < b.action ? -1 : 1));
}

/** A player's hand is not perfect: deterministic aim error of up to ~1.3 degrees, from the match seed. */
export function withAimError(action: string, seed: string, shotNo: number): string {
  const m = /^(s:[^;]+);(-?\d+),(-?\d+);(.*)$/.exec(action);
  if (!m) return action;
  let h = 0x811c9dc5;
  const key = `${seed}:aim:${shotNo}`;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  const e = ((h % 2001) - 1000) / 1000 * 0.022; // radians, small-angle (up to ~1.3 degrees)
  const dx = Number(m[2]), dy = Number(m[3]);
  return `${m[1]};${Math.round(dx - e * dy)},${Math.round(dy + e * dx)};${m[4]}`;
}

PERSONALITIES.push(
  {
    key: 'pool-aggressor', name: 'Aggressor', game: 'pool',
    blurb: 'Goes for pots, hits firmly, rarely plays safe.',
    scorer: { features: POOL_V1, weights: [8, 3, 2, 2, 3, 15, 0, -6] },
    onchain: { circuits: KAVREN, id: 9n, tx: '0xee69e3e2dd61ecc6d06509aef0e996a0c36fa41a27ebcf4910bee4e484c07395' },
  },
  {
    key: 'pool-guardian', name: 'Guardian', game: 'pool',
    blurb: 'Takes only the clean pots and plays safe otherwise.',
    scorer: { features: POOL_V1, weights: [10, 6, 3, 3, -2, 15, -3, 2] },
    onchain: { circuits: KAVREN, id: 10n, tx: '0xc93310c9a8612dcbeebc0a061e985118adf3fde40b11b35afa04d5ca47fe0aec' },
  },
  {
    key: 'pool-balanced', name: 'Balanced', game: 'pool',
    blurb: 'Pots what is on, with sensible pace.',
    scorer: { features: POOL_V1, weights: [9, 4, 3, 2, 0, 15, -1, -2] },
    onchain: { circuits: KAVREN, id: 11n, tx: '0xa48bb58d1bd7acdf49c1cfe1dc4180f64dbabd6ba8a43ab17986b01562054381' },
  },
);

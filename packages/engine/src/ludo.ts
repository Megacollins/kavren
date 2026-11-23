// Ludo, 2-4 players.
// Colours sit clockwise: red (start square 0), green (13), yellow (26), blue (39). Two players use red and yellow.
// A token's `progress` is relative to its own start: -1 = yard, 0..50 = main track
// (absolute square (start + progress) % 52), 51..55 = its home column, 56 = home.
// Rules:
// - A 6 is needed to leave the yard (onto progress 0). Finishing needs the exact roll.
// - Landing on an opponent outside a safe square sends it back to its yard.
//   Safe squares: every start square and the star 8 squares after each start (0, 8, 13, 21, 26, 34, 39, 47).
// - Rolling a 6, capturing, or bringing a token home earns another roll. Three 6s in a row forfeit the turn.
// - The first player with all four tokens home wins.
// Dice are deterministic: roll n of the match is hash32(`${seed}:${n}`) % 6 + 1. In online play the
// server keeps the seed secret until the match ends (commit-reveal), so dice cannot be predicted.
// Actions: "r" (roll), "m<token>" (move token 0-3), "p" (pass, only when the roll allows no move).

import { IllegalAction, hash32, type GameEngine, type Outcome, type Seat } from './core.ts';

export const COLOURS = ['red', 'green', 'yellow', 'blue'] as const;
export type Colour = (typeof COLOURS)[number];
export const START: Record<Colour, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const HOME = 56;

export interface LudoConfig {
  players?: 2 | 3 | 4;
}

export interface LudoState {
  readonly seed: string;
  readonly colours: readonly Colour[]; // seat -> colour
  readonly tokens: readonly (readonly number[])[]; // seat -> 4 progress values
  readonly turn: Seat;
  readonly roll: number | null; // die showing, waiting for a move; null = waiting for a roll
  readonly sixes: number; // consecutive sixes this turn
  readonly rolls: number; // total rolls so far (dice index)
  readonly lastCapture: { seat: Seat; token: number } | null;
}

export type LudoAction = { t: 'roll' } | { t: 'move'; token: number } | { t: 'pass' };

export const absolute = (colour: Colour, progress: number) =>
  progress >= 0 && progress <= 50 ? (START[colour] + progress) % 52 : null;

export function die(seed: string, n: number) {
  return (hash32(`${seed}:${n}`) % 6) + 1;
}

function target(progress: number, roll: number): number | null {
  if (progress === HOME) return null;
  if (progress === -1) return roll === 6 ? 0 : null;
  const t = progress + roll;
  return t <= HOME ? t : null;
}

export function movableTokens(s: LudoState): number[] {
  if (s.roll === null) return [];
  return s.tokens[s.turn].flatMap((p, i) => (target(p, s.roll!) === null ? [] : [i]));
}

const nextSeat = (s: LudoState): Seat => (s.turn + 1) % s.colours.length;

export const ludo: GameEngine<LudoState, LudoAction, LudoConfig> = {
  id: 'ludo',
  seats: { min: 2, max: 4 },
  init: (config, seed) => {
    const n = config.players ?? 4;
    const colours: Colour[] = n === 2 ? ['red', 'yellow'] : n === 3 ? ['red', 'green', 'yellow'] : [...COLOURS];
    return { seed, colours, tokens: colours.map(() => [-1, -1, -1, -1]), turn: 0, roll: null, sixes: 0, rolls: 0, lastCapture: null };
  },
  toAct: (s) => (ludo.outcome(s).over ? null : s.turn),
  legalActions: (s) => {
    if (ludo.outcome(s).over) return [];
    if (s.roll === null) return [{ t: 'roll' }];
    const m = movableTokens(s);
    return m.length ? m.map((token) => ({ t: 'move', token }) as LudoAction) : [{ t: 'pass' }];
  },
  apply: (s, a) => {
    const text = ludo.encode(a);
    if (ludo.outcome(s).over) throw new IllegalAction(text, 'game is over');
    if (a.t === 'roll') {
      if (s.roll !== null) throw new IllegalAction(text, 'already rolled');
      const roll = die(s.seed, s.rolls);
      const sixes = roll === 6 ? s.sixes + 1 : 0;
      if (sixes === 3) {
        // Third six in a row: turn is forfeited.
        return { ...s, roll: null, sixes: 0, rolls: s.rolls + 1, turn: nextSeat(s), lastCapture: null };
      }
      return { ...s, roll, sixes, rolls: s.rolls + 1, lastCapture: null };
    }
    if (s.roll === null) throw new IllegalAction(text, 'roll first');
    const movable = movableTokens(s);
    if (a.t === 'pass') {
      if (movable.length) throw new IllegalAction(text, 'a move is available');
      return { ...s, roll: null, sixes: 0, turn: nextSeat(s) };
    }
    if (!movable.includes(a.token)) throw new IllegalAction(text, 'that token cannot move');
    const colour = s.colours[s.turn];
    const to = target(s.tokens[s.turn][a.token], s.roll)!;
    const tokens = s.tokens.map((t) => t.slice());
    tokens[s.turn][a.token] = to;
    let lastCapture: LudoState['lastCapture'] = null;
    const sq = absolute(colour, to);
    if (sq !== null && !SAFE.has(sq)) {
      s.colours.forEach((c, seat) => {
        if (seat === s.turn) return;
        tokens[seat].forEach((p, i) => {
          if (absolute(c, p) === sq) {
            tokens[seat][i] = -1;
            lastCapture = { seat, token: i };
          }
        });
      });
    }
    const bonus = s.roll === 6 || lastCapture !== null || to === HOME;
    const done = tokens[s.turn].every((p) => p === HOME);
    return {
      ...s,
      tokens,
      roll: null,
      sixes: bonus && s.roll === 6 ? s.sixes : 0,
      turn: bonus && !done ? s.turn : nextSeat(s),
      lastCapture,
    };
  },
  outcome: (s): Outcome => {
    const w = s.tokens.findIndex((t) => t.every((p) => p === HOME));
    return w >= 0 ? { over: true, winners: [w], reason: 'all tokens home' } : { over: false, winners: [] };
  },
  encode: (a) => (a.t === 'roll' ? 'r' : a.t === 'pass' ? 'p' : `m${a.token}`),
  decode: (t) => {
    if (t === 'r') return { t: 'roll' };
    if (t === 'p') return { t: 'pass' };
    if (/^m[0-3]$/.test(t)) return { t: 'move', token: Number(t[1]) };
    throw new IllegalAction(t, 'not a Ludo action');
  },
};

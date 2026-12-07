// Naija Ludo, 2-4 players, with two dice or one. The board, its squares and token progress are those of ./ludo.ts.
// Houses:
// - Two players hold two opposite houses each (red + yellow against green + blue): one player, one roll, 8 tokens.
//   Three or four players hold one house each. A token always follows its own house's path and home column.
// - A player's houses never capture or block each other. The first player with every token finished wins.
// Always:
// - Leaving the yard needs a 6 showing on a die; the sum of two dice never counts. Home needs the exact number.
// - Start and star squares are safe. Landing on opponents anywhere else sends them to their yard, and the capturing token is
//   finished on the spot (TAKEN, kept apart from HOME, which is reached through the home column).
// - Each die is played on its own, on any of the player's tokens. Both must be used when that is legally possible;
//   otherwise the one that can be. A capture is always allowed, even if it leaves the other die with nothing to move. If nothing can move, the turn passes.
// - A six (double 6 with two dice, a 6 with one) or a capture earns another roll: one, however many reasons there are,
//   and only once both dice have been played or the one left cannot be.
// Options (config.rules); rated play always uses NAIJA_RATED:
// - blockades: two tokens of one house on a track square cannot be passed or landed on by opponents.
// - killToGoHome: no token enters a home column until its player has captured, with any token of either house.
//   Until then tokens go round again, so a game can never lock up with everyone waiting.
// - threeSixes: the third six in a row ends the turn at once and is not played.
// - mustCapture: while a capture is possible with the dice left, a play that leads to one must be chosen.
// Actions are single dice, so the state always says which die is left:
//   "r" roll · "p" pass (nothing can move) · "a5" die A on the player's token 5 (0-3 first house, 4-7 second).

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';
import { COLOURS, die, HOME, SAFE, START, type Colour } from './ludo.ts';

export interface NaijaRules {
  dice: 1 | 2;
  blockades: boolean;
  killToGoHome: boolean;
  threeSixes: boolean;
  mustCapture: boolean;
}
export const NAIJA_RATED: NaijaRules = { dice: 2, blockades: false, killToGoHome: false, threeSixes: true, mustCapture: false };

export interface NaijaConfig {
  ruleset: 'naija';
  players?: 2 | 3 | 4;
  rules?: Partial<NaijaRules>;
}

/** Progress of a token on the track square just before its own start: passed only when going round again. */
export const LAP = 57;
/** Progress of a token finished by a capture. A normal finish is HOME. */
export const TAKEN = 58;
export const naijaDone = (p: number) => p === HOME || p === TAKEN;

export interface NaijaState {
  readonly ruleset: 'naija';
  readonly seed: string;
  readonly colours: readonly Colour[]; // the houses in play
  readonly owners: readonly Seat[]; // house -> the seat that holds it
  readonly tokens: readonly (readonly number[])[]; // house -> 4 progress values
  readonly turn: Seat;
  readonly dice: readonly number[] | null; // null = waiting for a roll
  readonly used: readonly boolean[]; // which of the dice have been played
  readonly rolls: number; // dice thrown so far
  readonly rules: NaijaRules;
  readonly again: boolean; // the player to act has earned this roll
  readonly sixes: number; // sixes in a row this turn
  readonly kills: readonly boolean[]; // seat has captured in this game
  readonly captured: boolean; // a capture was made with this roll, so another roll is due
  /** The last capture, kept until the next roll: which token finished, and who went back to the yard. */
  readonly capture: { house: number; token: number; victims: readonly { house: number; token: number }[] } | null;
  readonly lost: { seat: Seat; dice: readonly number[] } | null; // a roll just lost to the three-sixes rule
}

export interface NaijaMove {
  die: 0 | 1;
  token: number; // the player's token, 0-7
}
/** A whole turn: the dice in the order they are played, and where it leads. */
export interface NaijaPlan {
  moves: NaijaMove[];
  captures: number;
  after: NaijaState;
}

/** Squares from the token's own start along the shared track, or null off it. */
const along = (p: number) => (p === LAP ? 51 : p >= 0 && p <= 50 ? p : null);
export const naijaSquare = (c: Colour, p: number) => {
  const r = along(p);
  return r === null ? null : (START[c] + r) % 52;
};
export const housesOf = (s: Pick<NaijaState, 'owners'>, seat: Seat) => s.owners.flatMap((o, house) => (o === seat ? [house] : []));
/** A player's token number as a house and a token of that house, and back. */
export const tokenAt = (s: Pick<NaijaState, 'owners'>, seat: Seat, n: number) => ({ house: housesOf(s, seat)[Math.floor(n / 4)], token: n % 4 });
export const tokenNo = (s: Pick<NaijaState, 'owners'>, house: number, token: number) => housesOf(s, s.owners[house]).indexOf(house) * 4 + token;

/** Where one die takes a token and the track squares it touches; null when it cannot move. */
function travel(p: number, roll: number, mayGoHome: boolean): { to: number; track: number[] } | null {
  if (naijaDone(p)) return null;
  if (p === -1) return roll === 6 ? { to: 0, track: [0] } : null;
  const r = along(p);
  if (r === null) return p + roll <= HOME ? { to: p + roll, track: [] } : null; // in the home column
  const homeward = mayGoHome && r <= 50; // from square 51 the home column is behind it: one more lap
  const track: number[] = [];
  for (let k = 1; k <= roll; k++) if (!homeward || r + k <= 50) track.push((r + k) % 52);
  if (homeward) return { to: r + roll, track }; // at most 56, home
  const end = (r + roll) % 52;
  return { to: end === 51 ? LAP : end, track };
}

type Position = Pick<NaijaState, 'tokens' | 'kills' | 'capture'>;

/** One die on one token, whatever the rest of the turn; null when that die cannot move that token. */
function step(s: NaijaState, at: Position, m: NaijaMove): (Position & { hit: boolean }) | null {
  const { house, token } = tokenAt(s, s.turn, m.token);
  const colour = s.colours[house];
  if (colour === undefined) return null;
  const t = travel(at.tokens[house][token], s.dice![m.die], !s.rules.killToGoHome || at.kills[s.turn]);
  if (!t) return null;
  const rivals = s.owners.flatMap((o, h) => (o === s.turn ? [] : [h]));
  const on = (h: number, sq: number) => at.tokens[h].flatMap((p, i) => (naijaSquare(s.colours[h], p) === sq ? [i] : []));
  if (s.rules.blockades && t.track.some((rel) => rivals.some((h) => on(h, (START[colour] + rel) % 52).length >= 2))) return null;
  const sq = naijaSquare(colour, t.to);
  const victims = sq === null || SAFE.has(sq) ? [] : rivals.flatMap((h) => on(h, sq).map((i) => ({ house: h, token: i })));
  const tokens = at.tokens.map((x) => x.slice());
  for (const v of victims) tokens[v.house][v.token] = -1;
  tokens[house][token] = victims.length ? TAKEN : t.to;
  return victims.length
    ? { tokens, hit: true, kills: at.kills.map((k, seat) => k || seat === s.turn), capture: { house, token, victims } }
    : { tokens, hit: false, kills: at.kills, capture: at.capture };
}

const won = (s: Pick<NaijaState, 'owners'>, tokens: NaijaState['tokens'], seat: Seat) => housesOf(s, seat).every((h) => tokens[h].every(naijaDone));
const isSix = (dice: readonly number[]) => dice.every((d) => d === 6);
const unused = (s: NaijaState) => (s.dice ?? []).flatMap((_, d) => (s.used[d] ? [] : [d as 0 | 1]));

/** Every token one die can move from a position, ignoring the rules about the turn as a whole. */
function reach(s: NaijaState, at: Position, d: 0 | 1) {
  const out: { move: NaijaMove; to: Position & { hit: boolean } }[] = [];
  for (let token = 0; token < housesOf(s, s.turn).length * 4; token++) {
    const to = step(s, at, { die: d, token });
    if (to) out.push({ move: { die: d, token }, to });
  }
  return out;
}

/** The plays allowed now, one die each. Empty when there is no roll, or nothing can move. */
export function naijaMoves(s: NaijaState): NaijaMove[] {
  const left = unused(s);
  const found = left.flatMap((d) => {
    const other = left.find((x) => x !== d);
    return reach(s, s, d).map((r) => {
      const then = other === undefined || won(s, r.to.tokens, s.turn) ? null : reach(s, r.to, other);
      return { move: r.move, complete: then === null || then.length > 0 || r.to.hit, captures: r.to.hit || !!then?.some((x) => x.to.hit) };
    });
  });
  const full = found.filter((x) => x.complete); // both dice, when any order allows it; a capture is never ruled out for that
  const pool = full.length ? full : found;
  const hits = s.rules.mustCapture ? pool.filter((x) => x.captures) : [];
  return (hits.length ? hits : pool).map((x) => x.move);
}

export const encodeNaija = (m: NaijaMove) => `${'ab'[m.die]}${m.token}`;
/** The single-die actions of a plan written as one string ("a0b5"). */
export const planActions = (text: string) => text.match(/[ab]\d/g) ?? [text];

/** Every whole turn that can be played with the dice left, each one die after another through apply(). */
export function naijaPlans(s: NaijaState): NaijaPlan[] {
  return naijaMoves(s).flatMap((m) => {
    const after = ludoNaija.apply(s, encodeNaija(m));
    const hit = after.capture !== s.capture ? 1 : 0;
    if (!after.dice || after.turn !== s.turn) return [{ moves: [m], captures: hit, after }];
    return naijaPlans(after).map((p) => ({ moves: [m, ...p.moves], captures: hit + p.captures, after: p.after }));
  });
}

/** Fills in and cleans requested options. */
export function naijaRules(raw?: Partial<NaijaRules> | null): NaijaRules {
  const on = (k: Exclude<keyof NaijaRules, 'dice'>) => (typeof raw?.[k] === 'boolean' ? raw[k] : NAIJA_RATED[k]);
  return { dice: raw?.dice === 1 || raw?.dice === 2 ? raw.dice : NAIJA_RATED.dice, blockades: on('blockades'), killToGoHome: on('killToGoHome'), threeSixes: on('threeSixes'), mustCapture: on('mustCapture') };
}

/** "Red", or "Red + Yellow" for a player with two houses. */
export const naijaSide = (players: number, seat: Seat): string => {
  const name = (c: string) => c[0].toUpperCase() + c.slice(1);
  const { colours, owners } = houses(players);
  return colours.filter((_, h) => owners[h] === seat).map(name).join(' + ');
};
function houses(players: number): { colours: Colour[]; owners: Seat[] } {
  if (players === 2) return { colours: [...COLOURS], owners: [0, 1, 0, 1] };
  const colours: Colour[] = players === 3 ? ['red', 'green', 'yellow'] : [...COLOURS];
  return { colours, owners: colours.map((_, i) => i) };
}

export const ludoNaija: GameEngine<NaijaState, string, NaijaConfig> = {
  id: 'ludo',
  seats: { min: 2, max: 4 },
  init: (config, seed) => {
    const players = config.players ?? 4;
    const { colours, owners } = houses(players);
    return {
      ruleset: 'naija', seed, colours, owners, tokens: colours.map(() => [-1, -1, -1, -1]), turn: 0, dice: null, used: [], rolls: 0,
      rules: naijaRules(config.rules), again: false, sixes: 0, kills: Array.from({ length: players }, () => false), captured: false, capture: null, lost: null,
    };
  },
  toAct: (s) => (ludoNaija.outcome(s).over ? null : s.turn),
  legalActions: (s) => {
    if (ludoNaija.outcome(s).over) return [];
    if (!s.dice) return ['r'];
    const moves = naijaMoves(s);
    return moves.length ? moves.map(encodeNaija) : ['p'];
  },
  apply: (s, a) => {
    if (ludoNaija.outcome(s).over) throw new IllegalAction(a, 'game is over');
    const next: Seat = (s.turn + 1) % s.kills.length;
    if (a === 'r') {
      if (s.dice) throw new IllegalAction(a, 'already rolled');
      const dice = Array.from({ length: s.rules.dice }, (_, i) => die(s.seed, s.rolls + i));
      const rolls = s.rolls + dice.length;
      const sixes = isSix(dice) ? s.sixes + 1 : 0;
      const clean = { ...s, rolls, again: false, captured: false, capture: null };
      if (s.rules.threeSixes && sixes === 3) return { ...clean, dice: null, used: [], sixes: 0, turn: next, lost: { seat: s.turn, dice } };
      return { ...clean, dice, used: dice.map(() => false), sixes, lost: null };
    }
    if (!s.dice) throw new IllegalAction(a, 'roll first');
    const moves = naijaMoves(s);
    let now: NaijaState = s;
    if (a === 'p') {
      if (moves.length) throw new IllegalAction(a, 'a move is available');
    } else {
      const m = moves.find((x) => encodeNaija(x) === a);
      if (!m) throw new IllegalAction(a, 'that die cannot be played there');
      const { hit, ...to } = step(s, s, m)!;
      now = { ...s, ...to, used: s.dice.map((_, d) => !!s.used[d] || d === m.die), captured: s.captured || hit };
      if (won(s, now.tokens, s.turn)) return { ...now, dice: null, used: [], sixes: 0 };
      if (naijaMoves(now).length) return now; // the other die is still to play
    }
    // The roll is over: both dice played, or the one left cannot be. Only now is an earned roll given.
    const again = isSix(s.dice) || now.captured;
    return { ...now, dice: null, used: [], captured: false, again, sixes: again ? s.sixes : 0, turn: again ? s.turn : next };
  },
  outcome: (s): Outcome => {
    const w = s.kills.findIndex((_, seat) => won(s, s.tokens, seat));
    return w >= 0 ? { over: true, winners: [w], reason: 'all tokens finished' } : { over: false, winners: [] };
  },
  encode: (a) => a,
  decode: (t) => {
    if (!/^(r|p|[ab][0-7])$/.test(t)) throw new IllegalAction(t, 'not a Naija Ludo action');
    return t;
  },
};

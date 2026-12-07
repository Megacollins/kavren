// Naija Ludo, 2-4 players, with one die or two. Same board and token numbers as ./ludo.ts, plus LAP (below).
// Always:
// - Leaving the yard needs a 6 showing on a die; the sum of two dice never counts. Home needs the exact number.
// - Landing on opponents sends them to their yard and earns another roll. Start and star squares are safe.
// - With one die, a 6 rolls again. With two, double 6 does. ("A six" below means either of these.)
// - With two dice, each moves one token by its own value: the same token or two, in either order. Both must be
//   used when that is legally possible; otherwise the one that can be. If nothing can move, the turn passes.
// - The first player with all four tokens home wins.
// Options (config.rules); rated play always uses NAIJA_RATED:
// - blockades: two tokens of one colour on a track square cannot be passed or landed on by opponents.
// - killToGoHome: no token enters the home column until its player has captured. Until then tokens go round again,
//   so a game can never lock up with everyone waiting.
// - threeSixes: the third six in a row ends the turn at once and is not played.
// - mustCapture: when some legal turn captures, the player must choose one that does.
// - captureGoesHome: a token that captures goes straight home.
// An action is the whole turn, so the engine decides what "use both" and "must capture" mean:
//   "r" roll · "p" pass · "a0" die A on token 0 · "b2a0" die B on token 2, then die A on token 0.

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';
import { COLOURS, die, HOME, SAFE, START, type Colour } from './ludo.ts';

export interface NaijaRules {
  dice: 1 | 2;
  blockades: boolean;
  killToGoHome: boolean;
  threeSixes: boolean;
  mustCapture: boolean;
  captureGoesHome: boolean;
}
export const NAIJA_RATED: NaijaRules = { dice: 2, blockades: false, killToGoHome: false, threeSixes: true, mustCapture: false, captureGoesHome: false };

export interface NaijaConfig {
  ruleset: 'naija';
  players?: 2 | 3 | 4;
  rules?: Partial<NaijaRules>;
}

/** Progress of a token on the track square just before its own start: passed only when going round again. */
export const LAP = 57;

export interface NaijaState {
  readonly ruleset: 'naija';
  readonly seed: string;
  readonly colours: readonly Colour[];
  readonly tokens: readonly (readonly number[])[];
  readonly turn: Seat;
  readonly dice: readonly number[] | null; // null = waiting for a roll
  readonly rolls: number; // dice thrown so far
  readonly rules: NaijaRules;
  readonly again: boolean; // the player to act has earned this roll
  readonly sixes: number; // sixes in a row this turn
  readonly kills: readonly boolean[]; // seat has captured
  readonly lost: { seat: Seat; dice: readonly number[] } | null; // a roll just lost to the three-sixes rule
}

export interface NaijaStep {
  die: 0 | 1;
  token: number;
}
export interface NaijaPosition {
  tokens: readonly (readonly number[])[];
  kills: readonly boolean[];
}
export interface NaijaPlan extends NaijaPosition {
  steps: NaijaStep[];
  captured: { seat: Seat; token: number }[];
}

/** Squares from the token's own start along the shared track, or null off it. */
const along = (p: number) => (p === LAP ? 51 : p >= 0 && p <= 50 ? p : null);
export const naijaSquare = (c: Colour, p: number) => {
  const r = along(p);
  return r === null ? null : (START[c] + r) % 52;
};

/** Where one die takes a token and the track squares it touches; null when it cannot move. */
function travel(p: number, roll: number, mayGoHome: boolean): { to: number; track: number[] } | null {
  if (p === HOME) return null;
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

/** One die on one token from a position, with any captures; null when that die cannot move that token. */
export function naijaStep(s: NaijaState, at: NaijaPosition, step: NaijaStep): (NaijaPosition & { captured: NaijaPlan['captured'] }) | null {
  const me = s.turn;
  const t = travel(at.tokens[me][step.token], s.dice![step.die], !s.rules.killToGoHome || at.kills[me]);
  if (!t) return null;
  const square = (rel: number) => (START[s.colours[me]] + rel) % 52;
  const on = (seat: number, sq: number) => at.tokens[seat].flatMap((p, i) => (naijaSquare(s.colours[seat], p) === sq ? [i] : []));
  const others = s.colours.flatMap((_, seat) => (seat === me ? [] : [seat]));
  if (s.rules.blockades && t.track.some((rel) => others.some((o) => on(o, square(rel)).length >= 2))) return null;
  const tokens = at.tokens.map((x) => x.slice());
  const captured: NaijaPlan['captured'] = [];
  const sq = naijaSquare(s.colours[me], t.to);
  if (sq !== null && !SAFE.has(sq))
    for (const seat of others)
      for (const token of on(seat, sq)) {
        tokens[seat][token] = -1;
        captured.push({ seat, token });
      }
  tokens[me][step.token] = captured.length && s.rules.captureGoesHome ? HOME : t.to;
  return { tokens, captured, kills: captured.length ? at.kills.map((k, i) => k || i === me) : at.kills };
}

const TOKENS = [0, 1, 2, 3];
const isWon = (t: readonly number[]) => t.every((p) => p === HOME);
const isSix = (dice: readonly number[]) => dice.every((d) => d === 6);

/** Every legal way to play the dice showing. Empty when the player must pass. */
export function naijaPlans(s: NaijaState): NaijaPlan[] {
  if (!s.dice) return [];
  const orders: (0 | 1)[][] = s.dice.length === 1 ? [[0]] : [[0, 1], [1, 0]];
  const singles: NaijaPlan[] = [];
  const full: NaijaPlan[] = [];
  for (const [first, second] of orders)
    for (const token of TOKENS) {
      const one = naijaStep(s, s, { die: first, token });
      if (!one) continue;
      const plan: NaijaPlan = { steps: [{ die: first, token }], ...one };
      if (second === undefined || isWon(one.tokens[s.turn])) {
        full.push(plan); // one die only, or the game is won and the other die is not needed
        continue;
      }
      singles.push(plan);
      for (const t2 of TOKENS) {
        const two = naijaStep(s, one, { die: second, token: t2 });
        if (two) full.push({ steps: [...plan.steps, { die: second, token: t2 }], tokens: two.tokens, kills: two.kills, captured: [...one.captured, ...two.captured] });
      }
    }
  const plans = full.length ? full : singles;
  const hits = s.rules.mustCapture ? plans.filter((p) => p.captured.length) : [];
  return hits.length ? hits : plans;
}

export const encodePlan = (p: { steps: NaijaStep[] }) => p.steps.map((x) => `${'ab'[x.die]}${x.token}`).join('');

/** Fills in and cleans requested options. */
export function naijaRules(raw?: Partial<NaijaRules> | null): NaijaRules {
  const on = (k: Exclude<keyof NaijaRules, 'dice'>) => (typeof raw?.[k] === 'boolean' ? raw[k] : NAIJA_RATED[k]);
  return {
    dice: raw?.dice === 1 || raw?.dice === 2 ? raw.dice : NAIJA_RATED.dice,
    blockades: on('blockades'), killToGoHome: on('killToGoHome'), threeSixes: on('threeSixes'), mustCapture: on('mustCapture'), captureGoesHome: on('captureGoesHome'),
  };
}

export const ludoNaija: GameEngine<NaijaState, string, NaijaConfig> = {
  id: 'ludo',
  seats: { min: 2, max: 4 },
  init: (config, seed) => {
    const n = config.players ?? 4;
    const colours: Colour[] = n === 2 ? ['red', 'yellow'] : n === 3 ? ['red', 'green', 'yellow'] : [...COLOURS];
    return {
      ruleset: 'naija', seed, colours, tokens: colours.map(() => [-1, -1, -1, -1]), turn: 0, dice: null, rolls: 0,
      rules: naijaRules(config.rules), again: false, sixes: 0, kills: colours.map(() => false), lost: null,
    };
  },
  toAct: (s) => (ludoNaija.outcome(s).over ? null : s.turn),
  legalActions: (s) => {
    if (ludoNaija.outcome(s).over) return [];
    if (!s.dice) return ['r'];
    const plans = naijaPlans(s);
    return plans.length ? plans.map(encodePlan) : ['p'];
  },
  apply: (s, a) => {
    if (ludoNaija.outcome(s).over) throw new IllegalAction(a, 'game is over');
    const next: Seat = (s.turn + 1) % s.colours.length;
    if (a === 'r') {
      if (s.dice) throw new IllegalAction(a, 'already rolled');
      const dice = Array.from({ length: s.rules.dice }, (_, i) => die(s.seed, s.rolls + i));
      const rolls = s.rolls + dice.length;
      const sixes = isSix(dice) ? s.sixes + 1 : 0;
      if (s.rules.threeSixes && sixes === 3) return { ...s, dice: null, rolls, sixes: 0, again: false, turn: next, lost: { seat: s.turn, dice } };
      return { ...s, dice, rolls, sixes, lost: null };
    }
    if (!s.dice) throw new IllegalAction(a, 'roll first');
    const plans = naijaPlans(s);
    let after: NaijaPosition = s;
    let again = isSix(s.dice);
    if (a === 'p') {
      if (plans.length) throw new IllegalAction(a, 'a move is available');
    } else {
      const plan = plans.find((x) => encodePlan(x) === a);
      if (!plan) throw new IllegalAction(a, 'that turn is not allowed');
      after = plan;
      again = (again || plan.captured.length > 0) && !isWon(plan.tokens[s.turn]);
    }
    return { ...s, tokens: after.tokens, kills: after.kills, dice: null, again, sixes: again ? s.sixes : 0, turn: again ? s.turn : next };
  },
  outcome: (s): Outcome => {
    const w = s.tokens.findIndex(isWon);
    return w >= 0 ? { over: true, winners: [w], reason: 'all tokens home' } : { over: false, winners: [] };
  },
  encode: (a) => a,
  decode: (t) => {
    if (!/^(r|p|[ab][0-3]|a[0-3]b[0-3]|b[0-3]a[0-3])$/.test(t)) throw new IllegalAction(t, 'not a Naija Ludo action');
    return t;
  },
};

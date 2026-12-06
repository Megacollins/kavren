// Naija Ludo: the two-dice game, 2-4 players. Same board, tokens and progress values as ./ludo.ts.
// - Roll two dice. Each die moves one token by its own value; both may go to the same token, in either order.
// - Leaving the yard needs a 6 showing on one die. The sum of the dice never counts.
// - Both dice must be used when that is legally possible. If only one can be used, it is used.
//   If neither can, the turn passes.
// - Home needs the exact number on a die. The first player with all four tokens home wins.
// - Landing on opponents sends them back to their yard.
// House rules (config.rules): which roll earns another one, whether a capture does, and whether the start
// and star squares are safe. Rated play always uses NAIJA_RATED.
// An action is the whole turn, so "use both if you can" is decided by the engine:
//   "r" roll · "p" pass · "a0" die A on token 0 · "b2a0" die B on token 2, then die A on token 0.

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';
import { absolute, COLOURS, die, HOME, SAFE, type Colour } from './ludo.ts';

export interface NaijaRules {
  extraRoll: 'none' | 'six' | 'double-six';
  extraOnCapture: boolean;
  safeSquares: boolean;
}
export const NAIJA_RATED: NaijaRules = { extraRoll: 'double-six', extraOnCapture: false, safeSquares: false };

export interface NaijaConfig {
  ruleset: 'naija';
  players?: 2 | 3 | 4;
  rules?: Partial<NaijaRules>;
}

export interface NaijaState {
  readonly ruleset: 'naija';
  readonly seed: string;
  readonly colours: readonly Colour[];
  readonly tokens: readonly (readonly number[])[];
  readonly turn: Seat;
  readonly dice: readonly [number, number] | null; // null = waiting for a roll
  readonly rolls: number; // dice thrown so far (two per roll)
  readonly rules: NaijaRules;
  readonly again: boolean; // this roll was earned by the last turn
}

export interface NaijaStep {
  die: 0 | 1;
  token: number;
}
export interface NaijaPlan {
  steps: NaijaStep[];
  tokens: number[][]; // every seat's tokens after the plan
  captured: { seat: Seat; token: number }[];
}

type Tokens = readonly (readonly number[])[];

const target = (progress: number, roll: number): number | null => {
  if (progress === HOME) return null;
  if (progress === -1) return roll === 6 ? 0 : null;
  return progress + roll <= HOME ? progress + roll : null;
};

/** One die on one token, with any captures; null when that die cannot move that token. */
export function naijaStep(s: NaijaState, tokens: Tokens, step: NaijaStep): { tokens: number[][]; captured: NaijaPlan['captured'] } | null {
  const to = target(tokens[s.turn][step.token], s.dice![step.die]);
  if (to === null) return null;
  const next = tokens.map((t) => t.slice());
  next[s.turn][step.token] = to;
  const captured: NaijaPlan['captured'] = [];
  const sq = absolute(s.colours[s.turn], to);
  if (sq !== null && !(s.rules.safeSquares && SAFE.has(sq)))
    s.colours.forEach((c, seat) => {
      if (seat === s.turn) return;
      next[seat].forEach((p, token) => {
        if (absolute(c, p) !== sq) return;
        next[seat][token] = -1;
        captured.push({ seat, token });
      });
    });
  return { tokens: next, captured };
}

const ORDERS: [0 | 1, 0 | 1][] = [[0, 1], [1, 0]];
const TOKENS = [0, 1, 2, 3];

/** Every legal way to play the dice showing. Empty when the player must pass. */
export function naijaPlans(s: NaijaState): NaijaPlan[] {
  if (!s.dice) return [];
  const singles: NaijaPlan[] = [];
  const full: NaijaPlan[] = [];
  for (const [first, second] of ORDERS)
    for (const token of TOKENS) {
      const one = naijaStep(s, s.tokens, { die: first, token });
      if (!one) continue;
      const steps: NaijaStep[] = [{ die: first, token }];
      if (one.tokens[s.turn].every((p) => p === HOME)) {
        full.push({ steps, ...one }); // the game is won: the other die is not needed
        continue;
      }
      singles.push({ steps, ...one });
      for (const t2 of TOKENS) {
        const two = naijaStep(s, one.tokens, { die: second, token: t2 });
        if (two) full.push({ steps: [...steps, { die: second, token: t2 }], tokens: two.tokens, captured: [...one.captured, ...two.captured] });
      }
    }
  return full.length ? full : singles;
}

export const encodePlan = (p: { steps: NaijaStep[] }) => p.steps.map((x) => `${'ab'[x.die]}${x.token}`).join('');

export function naijaRules(raw: Partial<NaijaRules> | undefined): NaijaRules {
  return {
    extraRoll: raw?.extraRoll === 'none' || raw?.extraRoll === 'six' || raw?.extraRoll === 'double-six' ? raw.extraRoll : NAIJA_RATED.extraRoll,
    extraOnCapture: typeof raw?.extraOnCapture === 'boolean' ? raw.extraOnCapture : NAIJA_RATED.extraOnCapture,
    safeSquares: typeof raw?.safeSquares === 'boolean' ? raw.safeSquares : NAIJA_RATED.safeSquares,
  };
}

export const ludoNaija: GameEngine<NaijaState, string, NaijaConfig> = {
  id: 'ludo',
  seats: { min: 2, max: 4 },
  init: (config, seed) => {
    const n = config.players ?? 4;
    const colours: Colour[] = n === 2 ? ['red', 'yellow'] : n === 3 ? ['red', 'green', 'yellow'] : [...COLOURS];
    return { ruleset: 'naija', seed, colours, tokens: colours.map(() => [-1, -1, -1, -1]), turn: 0, dice: null, rolls: 0, rules: naijaRules(config.rules), again: false };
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
    if (a === 'r') {
      if (s.dice) throw new IllegalAction(a, 'already rolled');
      return { ...s, dice: [die(s.seed, s.rolls), die(s.seed, s.rolls + 1)], rolls: s.rolls + 2 };
    }
    if (!s.dice) throw new IllegalAction(a, 'roll first');
    const plans = naijaPlans(s);
    const next: Seat = (s.turn + 1) % s.colours.length;
    if (a === 'p') {
      if (plans.length) throw new IllegalAction(a, 'a move is available');
      return { ...s, dice: null, turn: next, again: false };
    }
    const plan = plans.find((x) => encodePlan(x) === a);
    if (!plan) throw new IllegalAction(a, 'those dice cannot be played that way');
    const [x, y] = s.dice;
    const { extraRoll, extraOnCapture } = s.rules;
    const again =
      (extraRoll === 'six' && (x === 6 || y === 6)) ||
      (extraRoll === 'double-six' && x === 6 && y === 6) ||
      (extraOnCapture && plan.captured.length > 0);
    const won = plan.tokens[s.turn].every((p) => p === HOME);
    return { ...s, tokens: plan.tokens, dice: null, turn: again && !won ? s.turn : next, again: again && !won };
  },
  outcome: (s): Outcome => {
    const w = s.tokens.findIndex((t) => t.every((p) => p === HOME));
    return w >= 0 ? { over: true, winners: [w], reason: 'all tokens home' } : { over: false, winners: [] };
  },
  encode: (a) => a,
  decode: (t) => {
    if (!/^(r|p|[ab][0-3]|a[0-3]b[0-3]|b[0-3]a[0-3])$/.test(t)) throw new IllegalAction(t, 'not a Naija Ludo action');
    return t;
  },
};

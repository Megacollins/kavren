// The contract every Kavren game implements. Rules only: no rendering, networking or clocks.
//
// Determinism: a match is fully described by (game, config, seed, actions). Replaying the encoded
// actions from init() must reproduce every state exactly, on any machine. Engines therefore never
// read Math.random, Date or any other ambient state; randomness (Ludo dice) comes from `seed`.
// States are treated as immutable values: apply() returns a new state and never mutates its input.

export type GameId = 'chess' | 'checkers' | 'ludo' | 'pool';

export type Seat = number; // 0-based seat index

export interface Outcome {
  over: boolean;
  /** Seats that won. Empty with over=true means a draw. */
  winners: Seat[];
  reason?: string;
}

export class IllegalAction extends Error {
  readonly action: string;
  constructor(action: string, why: string) {
    super(`illegal action ${action}: ${why}`);
    this.action = action;
  }
}

export interface GameEngine<State, Action, Config = Record<string, never>> {
  readonly id: GameId;
  readonly seats: { min: number; max: number };
  /** Initial state. `seed` is the only source of randomness. */
  init(config: Config, seed: string): State;
  /** Seat to act, or null when the game is over. */
  toAct(state: State): Seat | null;
  /** Every legal action for the seat to act. Games with continuous actions (pool) return []. */
  legalActions(state: State): Action[];
  /** Pure transition. Throws IllegalAction for anything illegal. */
  apply(state: State, action: Action): State;
  outcome(state: State): Outcome;
  /** Stable text form for logs, replays and the network. decode(encode(a)) must equal a. */
  encode(action: Action): string;
  decode(text: string): Action;
}

export interface MatchRecord<Config = unknown> {
  game: GameId;
  config: Config;
  seed: string;
  actions: string[];
}

/** Rebuilds every state of a match from its record. Throws if any recorded action is illegal. */
export function replay<S, A, C>(engine: GameEngine<S, A, C>, record: MatchRecord<C>): S[] {
  if (record.game !== engine.id) throw new Error(`record is for ${record.game}, engine is ${engine.id}`);
  const states = [engine.init(record.config, record.seed)];
  for (const text of record.actions) states.push(engine.apply(states[states.length - 1], engine.decode(text)));
  return states;
}

/** Deterministic 32-bit hash (FNV-1a) of a string; the basis of seeded randomness in engines. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// One adapter per game: how the server creates, advances, times and redacts a match.
import { chess, checkers, ludo, pool, engineFor, naijaRules, rulesetOf, rulesetsOf, LIVE_RULESETS, type GameEngine } from '@kavren/engine';
import type { Game } from './store.ts';

export type Clock =
  | { kind: 'game'; baseMs: number; incMs: number } // chess clock; flag = loss
  | { kind: 'turn'; limitMs: number; onTimeout: 'lose' | 'auto' }; // per decision

export interface Adapter {
  engine: GameEngine<any, any, any>;
  seats: (config: any) => number;
  /** Cleans a requested config. Rated games ignore house rules. */
  config: (raw: any, rated?: boolean) => any;
  clock: Clock;
  /** State as sent to players: anything that would leak future randomness is removed. */
  view: (state: any) => any;
  /** Move the server plays when a turn timer runs out (only for onTimeout: 'auto'). */
  auto?: (state: any) => string;
}

export const ADAPTERS: Record<Game, Adapter> = {
  chess: {
    engine: chess,
    seats: () => 2,
    config: () => ({}),
    clock: { kind: 'game', baseMs: 10 * 60_000, incMs: 5_000 },
    view: (s) => s,
  },
  checkers: {
    engine: checkers,
    seats: () => 2,
    config: (raw) => ({ ruleset: rulesetOf('checkers', raw)!.id }),
    clock: { kind: 'game', baseMs: 10 * 60_000, incMs: 5_000 },
    view: (s) => s,
  },
  pool: {
    engine: pool,
    seats: () => 2,
    config: () => ({}),
    clock: { kind: 'turn', limitMs: 90_000, onTimeout: 'lose' },
    view: (s) => s,
  },
  ludo: {
    engine: ludo,
    seats: (c) => c.players,
    config: (raw, rated) => {
      const ruleset = rulesetOf('ludo', raw)!.id;
      const players = [2, 3, 4].includes(raw?.players) ? raw.players : 4;
      return { players, ruleset, ...(ruleset === 'naija' ? { rules: naijaRules(rated ? undefined : raw?.rules) } : {}) };
    },
    clock: { kind: 'turn', limitMs: 30_000, onTimeout: 'auto' },
    // The dice come from the seed: players must never see it before the match ends.
    view: (s) => ({ ...s, seed: '' }),
    auto: (s) => ludo.encode(ludo.legalActions(s)[0]),
  },
};

/** The adapter for a match: the game's own, with the engine (and timing) of its ruleset. */
export function adapterFor(game: Game, config: any): Adapter {
  const a = ADAPTERS[game];
  const engine = engineFor(game, config);
  if (engine === a.engine) return a;
  return {
    ...a,
    engine,
    clock: config?.ruleset === 'naija' ? { kind: 'turn', limitMs: 45_000, onTimeout: 'auto' } : a.clock, // two dice to plan
    ...(a.auto ? { auto: (st: any) => engine.encode(engine.legalActions(st)[0]) } : {}),
  };
}

/** Why a requested ruleset cannot be played, or null. RULESETS_ALL=1 opens unfinished ones (tests and local work). */
export function rulesetProblem(game: Game, id: unknown): string | null {
  if (id === undefined || id === null) return null;
  const r = rulesetsOf(game).find((x) => x.id === id);
  if (!r) return 'unknown ruleset';
  return process.env.RULESETS_ALL === '1' || LIVE_RULESETS.includes(r.id) ? null : 'That ruleset is not open yet.';
}

// One adapter per game: how the server creates, advances, times and redacts a match.
import { chess, checkers, ludo, pool, type GameEngine } from '@kavren/engine';
import type { Game } from './store.ts';

export type Clock =
  | { kind: 'game'; baseMs: number; incMs: number } // chess clock; flag = loss
  | { kind: 'turn'; limitMs: number; onTimeout: 'lose' | 'auto' }; // per decision

export interface Adapter {
  engine: GameEngine<any, any, any>;
  seats: (config: any) => number;
  config: (raw: any) => any;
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
    config: () => ({}),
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
    config: (raw) => ({ players: [2, 3, 4].includes(raw?.players) ? raw.players : 4 }),
    clock: { kind: 'turn', limitMs: 30_000, onTimeout: 'auto' },
    // The dice come from the seed: players must never see it before the match ends.
    view: (s) => ({ ...s, seed: '' }),
    auto: (s) => ludo.encode(ludo.legalActions(s)[0]),
  },
};

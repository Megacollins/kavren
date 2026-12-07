// Rulesets: different ways to play the same game. A match names its ruleset in config.ruleset; a config without
// one (every match before rulesets existed) means the default, so old records replay unchanged.

import type { GameEngine, GameId } from './core.ts';
import { chess } from './chess.ts';
import { checkers } from './checkers.ts';
import { draughts } from './draughts.ts';
import { ludo } from './ludo.ts';
import { ludoNaija } from './ludo-naija.ts';
import { pool } from './pool.ts';

export type RulesetId = 'english' | 'international' | 'classic' | 'naija';

export interface Ruleset {
  id: RulesetId;
  game: GameId;
  name: string;
  region?: string;
  line: string; // one-line description
  rules: string[]; // the "How it plays" sheet
  engine: GameEngine<any, any, any>;
}

export const RULESETS: Ruleset[] = [
  {
    id: 'english', game: 'checkers', name: 'English', line: '8×8 board, 12 pieces each. Kings move one square.', engine: checkers,
    rules: [
      'Red moves first. Men move one square diagonally forward and capture forward.',
      'If you can capture, you must. Keep jumping while you can; with several captures, pick any.',
      'A man that reaches the far row becomes a king and the move ends. Kings move and capture one square in any diagonal direction.',
      'You win when your opponent has no legal move. It is a draw if a position repeats three times, or after 40 moves each with no capture and no man moved.',
    ],
  },
  {
    id: 'international', game: 'checkers', name: 'International', region: 'Nigeria, West Africa', line: '10×10 board, 20 pieces each. Kings fly, and you must take the most.', engine: draughts,
    rules: [
      'White moves first. Men move one square diagonally forward, but capture forward and backward.',
      'If you can capture, you must, and you must choose the capture that takes the most pieces. Men and kings count the same.',
      'Kings fly: they move any distance along an open diagonal, capture from afar, and land on any free square behind the piece.',
      'Captured pieces stay on the board until the move ends, and cannot be jumped twice.',
      'A man becomes a king only if its move ends on the far row. Passing through during a capture does not count.',
      'You win when your opponent has no pieces or no move. Draws: a position three times, 25 king-only moves each without a capture, or too many moves against a lone king (16 each with three pieces, 5 with one or two, or 5 if it holds the long diagonal).',
    ],
  },
  {
    id: 'classic', game: 'ludo', name: 'Classic', line: 'One die. Safe squares, and a six rolls again.', engine: ludo,
    rules: [
      'Roll one die and move one token. A 6 brings a token out of the yard.',
      'A 6, a capture, or bringing a token home earns another roll. Three 6s in a row lose the turn.',
      'Landing on an opponent sends it back to its yard, except on start and star squares, which are safe.',
      'You need the exact number to reach home. First to bring all four tokens home wins.',
    ],
  },
  {
    id: 'naija', game: 'ludo', name: 'Naija', region: 'Nigeria', line: 'Two dice. Split them between tokens or stack them on one.', engine: ludoNaija,
    rules: [
      'Roll two dice. Each die is played on its own: use both on one token, or one each on two tokens, in either order.',
      'A token leaves the yard only with a real 6 on one die. 4 and 2 do not make a 6.',
      'You must use both dice if you can. If only one can be played, play that one. If neither can, the turn passes.',
      'Landing on an opponent sends it back to its yard.',
      'You need the exact number on a die to reach home. First to bring all four tokens home wins.',
      'Rated games: double 6 rolls again, a capture does not, and no square is safe. Private rooms can change these.',
    ],
  },
];

/**
 * Feature flag: rulesets players can choose. A ruleset is added here once its tests pass and its screens are checked.
 * Matches already played on a ruleset replay whether or not it is listed.
 */
export const LIVE_RULESETS: RulesetId[] = ['english', 'international', 'classic', 'naija'];

const DEFAULTS: Partial<Record<GameId, RulesetId>> = { checkers: 'english', ludo: 'classic' };
const PLAIN: Partial<Record<GameId, GameEngine<any, any, any>>> = { chess, pool };

export const rulesetsOf = (game: string) => RULESETS.filter((r) => r.game === game);
export const defaultRuleset = (game: string) => DEFAULTS[game as GameId] ?? null;

/** The ruleset a config asks for, or the game's default. Null for games with only one way to play. */
export function rulesetOf(game: string, config?: { ruleset?: string } | null): Ruleset | null {
  const list = rulesetsOf(game);
  return list.find((r) => r.id === config?.ruleset) ?? list.find((r) => r.id === DEFAULTS[game as GameId]) ?? null;
}

export function engineFor(game: string, config?: { ruleset?: string } | null): GameEngine<any, any, any> {
  const e = rulesetOf(game, config)?.engine ?? PLAIN[game as GameId];
  if (!e) throw new Error(`unknown game ${game}`);
  return e;
}

/** Ratings, queues and leaderboards are kept per key: "ludo" for the default rules, "ludo:naija" for the rest. */
export function ratingKey(game: string, config?: { ruleset?: string } | null): string {
  const r = rulesetOf(game, config);
  return r && r.id !== DEFAULTS[r.game] ? `${game}:${r.id}` : game;
}
export function parseRatingKey(key: string): { game: string; ruleset: Ruleset | null } {
  const [game, id] = key.split(':');
  return { game, ruleset: rulesetOf(game, { ruleset: id }) };
}

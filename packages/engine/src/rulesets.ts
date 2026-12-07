// Rulesets: different ways to play the same game. A match names its ruleset in config.ruleset; a config without
// one (every match before rulesets existed) means the default, so old records replay unchanged.

import type { GameEngine, GameId } from './core.ts';
import { chess } from './chess.ts';
import { checkers } from './checkers.ts';
import { DRAFT_RATED, draftOptions, draughts, nigerianDraft } from './draughts.ts';
import { ludo } from './ludo.ts';
import { ludoNaija, NAIJA_RATED, naijaRules } from './ludo-naija.ts';
import { pool } from './pool.ts';

export type RulesetId = 'english' | 'nigerian' | 'international' | 'classic' | 'naija';

export type RuleValues = Record<string, boolean | number>;
/** A setting the host of an unrated match can change. */
export interface RuleOption {
  key: string;
  label: string;
  help: string;
  /** For a setting that is not on/off. */
  choices?: { value: number; label: string }[];
}

export interface Ruleset {
  id: RulesetId;
  game: GameId;
  name: string;
  region?: string;
  line: string; // one-line description
  /** The "How it plays" sheet, for the given options (cleaned; rated values when absent). */
  rules: (options: RuleValues) => string[];
  options: RuleOption[];
  rated: RuleValues; // the fixed options of rated play
  clean: (raw?: any) => RuleValues;
  engine: GameEngine<any, any, any>;
}

const NONE = { options: [], rated: {}, clean: () => ({}) };
const yes = (on: unknown, text: string) => (on ? [text] : []);

export const RULESETS: Ruleset[] = [
  {
    ...NONE, id: 'english', game: 'checkers', name: 'English', line: '8×8 board, 12 pieces each. Kings move one square.', engine: checkers,
    rules: () => [
      'Red moves first. Men move one square diagonally forward and capture forward.',
      'If you can capture, you must. Keep jumping while you can; with several captures, pick any.',
      'A man that reaches the far row becomes a king and the move ends. Kings move and capture one square in any diagonal direction.',
      'You win when your opponent has no legal move. It is a draw if a position repeats three times, or after 40 moves each with no capture and no man moved.',
    ],
  },
  {
    id: 'nigerian', game: 'checkers', name: 'Nigerian Draft', region: 'Nigeria · West Africa', line: '10×10 board, 20 pieces each. Kings fly across the board, and you choose your capture.', engine: nigerianDraft,
    rated: { ...DRAFT_RATED }, clean: (raw) => ({ ...draftOptions(raw) }),
    options: [
      { key: 'menCaptureBackward', label: 'Pieces capture backward', help: 'Ordinary pieces can capture backward as well as forward. They still move only forward.' },
      { key: 'onePieceLoses', label: 'One piece left loses', help: 'A player reduced to a single piece loses at once.' },
    ],
    rules: (o) => [
      '10×10 board with 20 pieces each. White moves first. Pieces move one square diagonally forward.',
      o.menCaptureBackward ? 'Pieces can capture backward as well as forward.' : 'Pieces capture forward only.',
      'You must capture, but you choose which capture: you do not have to take the most. Keep going until that piece has nothing left to take.',
      'Kings fly across the board: they move any distance along an open diagonal, capture from afar, and land on any free square behind the piece.',
      'Captured pieces stay on the board until the move ends, and cannot be jumped twice.',
      'A piece that reaches the far row becomes a king. If it gets there during a capture, it stops and is crowned.',
      `You win when your opponent has no pieces or no legal move${o.onePieceLoses ? ', or is left with one piece' : ''}. It is a draw if a position repeats three times, or after 25 moves each with only kings moving and no capture.`,
    ],
  },
  {
    ...NONE, id: 'international', game: 'checkers', name: 'International', line: '10×10 board. Flying kings, and you must take the most.', engine: draughts,
    rules: () => [
      'White moves first. Men move one square diagonally forward, but capture forward and backward.',
      'If you can capture, you must, and you must choose the capture that takes the most pieces. Men and kings count the same.',
      'Kings fly: they move any distance along an open diagonal, capture from afar, and land on any free square behind the piece.',
      'A man becomes a king only if its move ends on the far row.',
      'You win when your opponent has no pieces or no move.',
    ],
  },
  {
    ...NONE, id: 'classic', game: 'ludo', name: 'Classic', line: 'One die. A 6, a capture or a token home rolls again.', engine: ludo,
    rules: () => [
      'Roll one die and move one token. A 6 brings a token out of the yard.',
      'A 6, a capture, or bringing a token home earns another roll. Three 6s in a row lose the turn.',
      'Landing on an opponent sends it back to its yard, except on start and star squares, which are safe.',
      'You need the exact number to reach home. First to bring all four tokens home wins.',
    ],
  },
  {
    id: 'naija', game: 'ludo', name: 'Naija', region: 'Nigeria · West Africa', line: 'Two dice, two houses each with 2 players, and a capture finishes your token.', engine: ludoNaija,
    rated: { ...NAIJA_RATED }, clean: (raw) => ({ ...naijaRules(raw) }),
    options: [
      { key: 'dice', label: 'Dice', help: 'Two dice are played separately. One die plays like Classic, with the options below.', choices: [{ value: 2, label: '2 dice' }, { value: 1, label: '1 die' }] },
      { key: 'blockades', label: 'Blockades', help: 'Two tokens of one house on a square cannot be passed or landed on by opponents.' },
      { key: 'killToGoHome', label: 'No home without a kill', help: 'Your tokens cannot enter a home column until one of them has captured. Until then they go round again.' },
      { key: 'threeSixes', label: 'Three sixes lose the turn', help: 'The third six in a row ends the turn and is not played. With two dice, that means three double 6s.' },
      { key: 'mustCapture', label: 'Must capture', help: 'If you can capture, you have to.' },
    ],
    rules: (o) => {
      const six = o.dice === 1 ? '6' : 'double 6';
      return [
        'With 2 players, each player holds two houses (Red and Yellow against Green and Blue). Your houses play as one team with 8 tokens. With 3 or 4 players, it is one house each.',
        ...(o.dice === 1
          ? ['Roll one die and move one token. A 6 brings a token out.']
          : [
              'Two dice: use each on a different token, or both on one, in either order.',
              'Only a 6 on one die brings a token out. Two dice that add up to 6 don’t count.',
              'You must use both dice if you can. If only one can be played, play that one. If neither can, the turn passes. A capture is always allowed, even if it wastes the other die.',
            ]),
        `${o.dice === 1 ? 'A 6' : 'Double 6'} or a capture earns one more roll${o.dice === 1 ? '' : ', after both dice are played'}.`,
        ...yes(o.threeSixes, `Three ${six}s in a row end the turn, and the third is not played.`),
        'Capture a token and it goes back to base, while yours finishes straight away. Start and star squares are safe.',
        ...yes(o.mustCapture, 'If you can capture, you have to.'),
        ...yes(o.blockades, 'Two tokens of one house on a square are a blockade: opponents cannot pass or land there.'),
        ...yes(o.killToGoHome, 'No home without a kill: until one of your tokens has captured, all of them pass the home column and go round again.'),
        'You need the exact number on a die to reach home. First to finish all their tokens wins, by capture or through the home column.',
      ];
    },
  },
];

/**
 * Feature flag: rulesets players can choose. A ruleset is added here once its tests pass and its screens are checked.
 * Matches already played on a ruleset replay whether or not it is listed.
 */
export const LIVE_RULESETS: RulesetId[] = ['english', 'nigerian', 'classic', 'naija'];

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

/** A clean config for a new match: its ruleset, and that ruleset's options (always the fixed set when rated). */
export function rulesConfig(game: string, raw: any, rated = false): { ruleset?: RulesetId; rules?: RuleValues } {
  const r = rulesetOf(game, raw);
  if (!r) return {};
  return { ruleset: r.id, ...(r.options.length ? { rules: r.clean(rated ? undefined : raw?.rules) } : {}) };
}
/** Every rule of a match, options included, as players see it before it starts. */
export function rulesOf(game: string, config?: { ruleset?: string; rules?: any } | null): string[] {
  const r = rulesetOf(game, config);
  return r ? r.rules(r.clean(config?.rules)) : [];
}

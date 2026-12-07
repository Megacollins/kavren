// Circuit Studio support: what each feature means, custom personalities, and local test matches.
// A Studio circuit uses exactly the same feature layouts as the published opponents, so a player's
// circuit can be fed the same inputs and compared move for move.

import { planActions, chess, checkers, ludo, pool, engineFor, ratingKey, type GameEngine, type GameId, type LudoState, type PoolState } from '@kavren/engine';
import { compileScorer } from './compiler.ts';
import {
  PERSONALITIES, CHESS_V0, CHECKERS_V1, LUDO_V1, POOL_V1,
  chessCandidates, checkersCandidates, ludoCandidates, poolCandidates, withAimError,
  type Personality, type Candidate,
} from './strategy.ts';
import { decide } from './decide.ts';

export const STUDIO_GAMES: GameId[] = ['chess', 'checkers', 'ludo', 'pool'];

export const LAYOUT: Record<GameId, string[]> = { chess: CHESS_V0, checkers: CHECKERS_V1, ludo: LUDO_V1, pool: POOL_V1 };

/** Plain-language meaning of every feature bit, in layout order. */
export const FEATURE_GUIDE: Record<GameId, { label: string; help: string }[]> = {
  chess: [
    { label: 'Captures', help: 'The move takes a piece.' },
    { label: 'Good trade', help: 'It takes a piece worth at least as much as the piece moving.' },
    { label: 'Gives check', help: 'The move puts the opponent in check.' },
    { label: 'Leaves it hanging', help: 'The moved piece can be taken cheaply or for free. Usually a negative weight.' },
    { label: 'Promotes', help: 'A pawn becomes a new piece.' },
    { label: 'Centre', help: 'Lands on the central squares.' },
    { label: 'Develops', help: 'Brings a knight or bishop off the back rank, or castles.' },
    { label: 'Checkmate', help: 'The move ends the game.' },
  ],
  checkers: [
    { label: 'Captures', help: 'The move jumps an opponent piece.' },
    { label: 'Multi-jump', help: 'It captures more than one piece.' },
    { label: 'Crowns', help: 'A man reaches the far row and becomes a king.' },
    { label: 'Offers a capture', help: 'After the move, the opponent can capture. Usually negative.' },
    { label: 'Breaks back row', help: 'Moves a man off your back row, which guards against kings. Usually negative.' },
    { label: 'Centre', help: 'Lands in the middle of the board.' },
    { label: 'King move', help: 'The piece moving is a king.' },
    { label: 'Edge', help: 'Lands on a side column, where it cannot be jumped.' },
  ],
  ludo: [
    { label: 'Leaves the yard', help: 'Brings a new token onto the board.' },
    { label: 'Captures', help: 'Lands on an opponent and sends it home.' },
    { label: 'Lands safe', help: 'Lands on a star or start square, where it cannot be captured.' },
    { label: 'Finishes', help: 'Brings the token home.' },
    { label: 'Enters home column', help: 'Moves into your coloured home stretch.' },
    { label: 'Threatened after', help: 'An opponent could land on it next roll. Usually negative.' },
    { label: 'Escapes a threat', help: 'The token was in danger before this move.' },
    { label: 'Lead token', help: 'Moves your most advanced token.' },
  ],
  pool: [
    { label: 'Clear path', help: 'Nothing blocks the cue ball or the object ball on its way to the pocket.' },
    { label: 'Easy cut', help: 'Nearly straight in (under about 30 degrees).' },
    { label: 'Medium cut', help: 'A cut of up to about 60 degrees.' },
    { label: 'Short pot', help: 'The object ball is close to the pocket.' },
    { label: 'Firm', help: 'Hit harder than needed.' },
    { label: 'Eight ball', help: 'The shot is on the 8, the winning ball.' },
    { label: 'Long shot', help: 'The cue ball travels a long way first. Usually negative.' },
    { label: 'Safety', help: 'Roll softly into a ball instead of trying to pot.' },
  ],
};

export function templatesFor(game: GameId): Personality[] {
  return PERSONALITIES.filter((p) => p.game === game);
}

export function makePersonality(game: GameId, name: string, weights: number[], onchain?: Personality['onchain']): Personality {
  if (weights.length !== 8 || weights.some((w) => !Number.isInteger(w) || Math.abs(w) > 15)) throw new Error('weights must be 8 integers between -15 and 15');
  return { key: `custom:${game}:${weights.join(',')}:${onchain?.id ?? 'draft'}`, name, game, blurb: '', scorer: { features: LAYOUT[game], weights }, onchain };
}

export function stats(p: Personality) {
  const c = compileScorer(p.scorer);
  return { gates: c.gates, bytes: c.netlist.length, outputs: c.nOut, maxScore: c.maxScore };
}

/** Candidates for whoever is to act in a state of the given game. */
export function candidatesFor(game: GameId, state: any): Candidate[] {
  if (game === 'chess') return chessCandidates(state);
  if (game === 'checkers') return checkersCandidates(state);
  if (game === 'ludo') return ludoCandidates(state);
  return poolCandidates(state);
}

/** Plays a chosen candidate: one action, or the dice of a Naija Ludo turn one after another. Every one is checked by the engine. */
export function playChoice(engine: GameEngine<any, any, any>, s: any, choice: string, onAction?: (a: string) => void) {
  for (const a of s.ruleset === 'naija' ? planActions(choice) : [choice]) {
    s = engine.apply(s, engine.decode(a));
    onAction?.(a);
  }
  return s;
}

/** The next action when there is nothing to decide, or the candidates to choose between. */
export function turnOf(engine: GameEngine<any, any, any>, game: GameId, s: any): { forced: string } | { candidates: Candidate[] } {
  const legal = engine.legalActions(s);
  if (legal.length === 1) return { forced: engine.encode(legal[0]) };
  const candidates = candidatesFor(game, s);
  return candidates.length === 1 ? { forced: candidates[0].action } : { candidates };
}

export interface TestResult {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  plies: number;
}

/**
 * Plays `games` local games between two personalities (scored locally, no chain calls), alternating
 * who goes first. Deterministic for a given seed. Ludo is played 2-player; pool uses the same seeded
 * aim error as the live opponents.
 */
export async function testMatch(game: GameId, mine: Personality, other: Personality, games: number, seed: string, onGame?: (i: number, r: 'win' | 'loss' | 'draw') => void, ruleset?: string): Promise<TestResult> {
  const regional = ratingKey(game, { ruleset }) !== game;
  const res: TestResult = { games, wins: 0, losses: 0, draws: 0, plies: 0 };
  for (let g = 0; g < games; g++) {
    const s0 = `${seed}:${g}`;
    const mySeat = g % 2;
    const seat = (n: number) => (n === mySeat ? mine : other);
    let winner: number[] = [];
    if (regional) {
      const config = { ruleset, players: 2 };
      const engine = engineFor(game, config);
      let s = engine.init(config, s0);
      let ply = 0;
      for (; ply < 2000 && engine.toAct(s) !== null; ply++) {
        const t = turnOf(engine, game, s);
        s = playChoice(engine, s, 'forced' in t ? t.forced : (await decide(seat(engine.toAct(s)!), t.candidates, s0, ply)).action);
      }
      winner = engine.outcome(s).winners;
      res.plies += ply;
    } else if (game === 'chess') {
      let s = chess.init({}, s0);
      for (let ply = 0; ply < 160 && chess.toAct(s) !== null; ply++) s = chess.apply(s, (await decide(seat(chess.toAct(s)!), chessCandidates(s), s0, ply)).action);
      winner = chess.outcome(s).winners;
      res.plies += s.moves.length;
    } else if (game === 'checkers') {
      let s = checkers.init({}, s0);
      let ply = 0;
      for (; ply < 200 && checkers.toAct(s) !== null; ply++) s = checkers.apply(s, (await decide(seat(checkers.toAct(s)!), checkersCandidates(s), s0, ply)).action);
      winner = checkers.outcome(s).winners;
      res.plies += ply;
    } else if (game === 'ludo') {
      let s: LudoState = ludo.init({ players: 2 }, s0);
      let ply = 0;
      for (; ply < 2000 && ludo.toAct(s) !== null; ply++) {
        const legal = ludo.legalActions(s);
        s = legal[0].t !== 'move' || legal.length === 1 ? ludo.apply(s, legal[0]) : ludo.apply(s, ludo.decode((await decide(seat(s.turn), ludoCandidates(s), s0, ply)).action));
      }
      winner = ludo.outcome(s).winners;
      res.plies += ply;
    } else {
      let s: PoolState = pool.init({}, s0);
      let n = 0;
      for (; n < 120 && !s.result; n++) s = pool.apply(s, withAimError((await decide(seat(s.turn), poolCandidates(s), s0, n)).action, s0, n));
      winner = s.result ? [s.result.winner] : [];
      res.plies += n;
    }
    const r = winner.length === 0 ? 'draw' : winner.includes(mySeat) ? 'win' : 'loss';
    if (r === 'win') res.wins++;
    else if (r === 'loss') res.losses++;
    else res.draws++;
    onGame?.(g, r);
  }
  return res;
}

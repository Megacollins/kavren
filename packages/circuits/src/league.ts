// Circuit League games: two published circuits play a full game, every decision scored by the circuit's
// eval() on X Layer. Unlike the browser opponents there is no local fallback: a decision that X Layer did
// not answer, or that disagrees with the local netlist, fails the game, so a league result is never
// produced without the chain. Forced moves (a single legal option, Ludo rolls) need no decision.
//
// The record (game, seed, circuits, actions) replays with the open engines; its keccak256 is what goes
// on chain as the replay hash.

import type { PublicClient } from 'viem';
import { keccak256, toBytes } from 'viem';
import { chess, checkers, ludo, pool, engineFor, ratingKey, type GameId, type LudoState, type PoolState } from '@kavren/engine';
import { chessCandidates, checkersCandidates, ludoCandidates, poolCandidates, withAimError, type Personality, type Candidate } from './strategy.ts';
import { decide, type Decision } from './decide.ts';
import { playChoice, turnOf } from './studio.ts';
import { pack, bytesToHex, hexToBytes } from './netlist.ts';
import { evalMany } from './tapeout.ts';
import { KAVREN_PROCESSOR } from './deployment.ts';

export interface LeagueDecision {
  ply: number;
  seat: number;
  circuit: number; // on-chain circuit id that decided
  options: number; // how many candidates were scored
  top: { label: string; score: number }[]; // best five, highest first
  chosen: string;
  ms: number;
}

export interface LeagueGame {
  game: GameId;
  ruleset?: string; // only when it is not the game's default
  seed: string;
  circuits: [number, number]; // seat 0, seat 1
  actions: string[];
  decisions: LeagueDecision[];
  winners: number[]; // seats
  reason: string;
}

/** Scores straight from the circuit on X Layer, for anyone re-checking a decision. */
export async function scoreOnChain(pc: PublicClient, circuit: number, candidates: Candidate[]): Promise<number[]> {
  const outs = await evalMany(pc, KAVREN_PROCESSOR.circuits, BigInt(circuit), candidates.map((c) => bytesToHex(pack(c.features))));
  return outs.map((o) => hexToBytes(o).reduce((s, x, i) => s + x * 256 ** i, 0));
}

/** Caps keep a game bounded; reaching one is a draw by move limit. */
const CAP: Record<GameId, number> = { chess: 300, checkers: 300, ludo: 3000, pool: 150 };

export const LEAGUE_CONFIG: Record<GameId, Record<string, unknown>> = { chess: {}, checkers: {}, ludo: { players: 2 }, pool: {} };

/** Engine config of a league game: always two seats. */
export const leagueConfig = (game: GameId, ruleset?: string | null) => (ruleset && ratingKey(game, { ruleset }) !== game ? { ...LEAGUE_CONFIG[game], ruleset } : LEAGUE_CONFIG[game]);

type Recorded = Pick<LeagueGame, 'game' | 'seed' | 'circuits' | 'actions' | 'ruleset'>;
/** The replay record whose keccak256 is posted on chain. Field order is fixed, and a default ruleset is left out,
 *  so records made before rulesets existed keep their hashes. */
export function leagueRecord(g: Recorded) {
  const regional = ratingKey(g.game, { ruleset: g.ruleset }) !== g.game;
  return JSON.stringify({ game: g.game, ...(regional ? { ruleset: g.ruleset } : {}), seed: g.seed, circuits: g.circuits, actions: g.actions });
}
export function replayHash(g: Recorded): `0x${string}` {
  return keccak256(toBytes(leagueRecord(g)));
}

export async function playLeagueGame(
  game: GameId,
  seats: [Personality, Personality],
  seed: string,
  pc: PublicClient,
  opts: { retries?: number; pauseMs?: number; ruleset?: string } = {},
): Promise<LeagueGame> {
  const retries = opts.retries ?? 3;
  const circuits: [number, number] = [Number(seats[0].onchain!.id), Number(seats[1].onchain!.id)];
  const actions: string[] = [];
  const decisions: LeagueDecision[] = [];

  const onChain = async (seat: number, cands: Candidate[], ply: number): Promise<Decision> => {
    let why = '';
    for (let i = 0; i <= retries; i++) {
      const d = await decide(seats[seat], cands, seed, ply, pc, 20_000);
      if (d.source === 'x-layer' && d.agreed === true) {
        const order = d.scores.map((s, k) => ({ label: cands[k].label, score: s })).sort((a, b) => b.score - a.score);
        decisions.push({ ply, seat, circuit: circuits[seat], options: cands.length, top: order.slice(0, 5), chosen: d.label, ms: d.ms });
        if (opts.pauseMs) await new Promise((r) => setTimeout(r, opts.pauseMs));
        return d;
      }
      if (d.source === 'x-layer' && d.agreed === false) throw new Error(`circuit #${circuits[seat]}: X Layer and the local netlist disagree at ply ${ply}`);
      why = d.error ?? 'no reason given';
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
    throw new Error(`no answer from X Layer for circuit #${circuits[seat]} at ply ${ply} (${why})`);
  };

  let winners: number[] = [];
  let reason = '';
  const regional = ratingKey(game, { ruleset: opts.ruleset }) !== game;
  if (regional) {
    const config = leagueConfig(game, opts.ruleset);
    const engine = engineFor(game, config);
    let s = engine.init(config, seed);
    while (actions.length < CAP[game] && engine.toAct(s) !== null) {
      const t = turnOf(engine, game, s);
      const choice = 'forced' in t ? t.forced : (await onChain(engine.toAct(s)!, t.candidates, actions.length)).action;
      s = playChoice(engine, s, choice, (a) => actions.push(a)); // a decision's ply is the index of its first action
    }
    if (engine.toAct(s) === null) ({ winners, reason = "" } = engine.outcome(s));
  } else if (game === 'chess') {
    let s = chess.init({}, seed);
    for (let ply = 0; ply < CAP.chess && chess.toAct(s) !== null; ply++) {
      const c = chessCandidates(s);
      const a = c.length === 1 ? c[0].action : (await onChain(chess.toAct(s)!, c, ply)).action;
      actions.push(a);
      s = chess.apply(s, chess.decode(a));
    }
    if (chess.toAct(s) === null) ({ winners, reason = "" } = chess.outcome(s));
  } else if (game === 'checkers') {
    let s = checkers.init({}, seed);
    for (let ply = 0; ply < CAP.checkers && checkers.toAct(s) !== null; ply++) {
      const c = checkersCandidates(s);
      const a = c.length === 1 ? c[0].action : (await onChain(checkers.toAct(s)!, c, ply)).action;
      actions.push(a);
      s = checkers.apply(s, checkers.decode(a));
    }
    if (checkers.toAct(s) === null) ({ winners, reason = "" } = checkers.outcome(s));
  } else if (game === 'ludo') {
    let s: LudoState = ludo.init(LEAGUE_CONFIG.ludo as any, seed);
    for (let ply = 0; ply < CAP.ludo && ludo.toAct(s) !== null; ply++) {
      const legal = ludo.legalActions(s);
      const a = legal[0].t !== 'move' || legal.length === 1 ? ludo.encode(legal[0]) : (await onChain(s.turn, ludoCandidates(s), ply)).action;
      actions.push(a);
      s = ludo.apply(s, ludo.decode(a));
    }
    if (ludo.toAct(s) === null) ({ winners, reason = "" } = ludo.outcome(s));
  } else {
    let s: PoolState = pool.init({}, seed);
    for (let n = 0; n < CAP.pool && !s.result; n++) {
      const c = poolCandidates(s);
      const a = withAimError(c.length === 1 ? c[0].action : (await onChain(s.turn, c, n)).action, seed, n);
      actions.push(a);
      s = pool.apply(s, pool.decode(a));
    }
    if (s.result) ({ winners, reason = "" } = pool.outcome(s));
  }
  if (!reason) reason = 'move limit reached: draw';
  return { game, ...(regional ? { ruleset: opts.ruleset } : {}), seed, circuits, actions, decisions, winners, reason };
}

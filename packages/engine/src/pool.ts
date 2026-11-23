// 8-ball rules (casual international rules, no called pockets), on the deterministic physics.
// - Player 0 breaks with ball in hand behind the head string. Groups stay open after the break.
// - Open table: the first object ball legally pocketed after the break decides the shooter's group.
// - Legal shot: the cue ball first strikes a ball of the shooter's group (any non-8 when open; the
//   8 once the group is cleared), and then a ball is pocketed or some ball touches a cushion.
// - Fouls (scratch, no contact, wrong ball first, no cushion) give the opponent ball in hand anywhere.
// - Pocketing a ball of your group keeps your turn. The 8 on the break is re-spotted.
// - Pocketing the 8 legally after clearing your group wins; pocketing it early or with a foul loses.
// Action text: "s:<place>;<dx>,<dy>;<power>;<side>,<vert>" where <place> is "-" or "<x>,<y>" in
// tenths of a millimetre (only with ball in hand), dx/dy any integers, power 0-1000 and spin -500..500
// in thousandths of a ball radius.

import { IllegalAction, type GameEngine, type Outcome, type Seat } from './core.ts';
import { simulate, rack, canPlace, TABLE, R, type Ball, type Shot, type SimResult } from './pool-physics.ts';

export type Group = 'solids' | 'stripes';
export interface PoolState {
  readonly balls: readonly Ball[];
  readonly turn: Seat;
  readonly groups: readonly [Group | null, Group | null];
  readonly ballInHand: 'kitchen' | 'anywhere' | null;
  readonly broken: boolean;
  readonly shots: number;
  readonly result: { winner: Seat; reason: string } | null;
  readonly last: { foul: string | null; pocketed: number[]; kept: boolean } | null;
}

export interface PoolAction {
  place: { x: number; y: number } | null; // metres
  shot: Shot;
}

export const groupOf = (n: number): Group | null => (n >= 1 && n <= 7 ? 'solids' : n >= 9 && n <= 15 ? 'stripes' : null);
const HEAD_X = TABLE.L / 4;

function remaining(balls: readonly Ball[], g: Group) {
  return balls.filter((b) => b.on && groupOf(b.n) === g).map((b) => b.n);
}

/** Balls the shooter may legally strike first. */
export function targets(s: PoolState): number[] {
  const g = s.groups[s.turn];
  if (!g) return s.balls.filter((b) => b.on && b.n !== 0 && b.n !== 8).map((b) => b.n);
  const left = remaining(s.balls, g);
  return left.length ? left : [8];
}

function freeSpot(balls: Ball[], x: number, y: number): { x: number; y: number } {
  for (let k = 0; k < 200; k++) {
    for (const sx of [1, -1]) {
      const px = x + sx * k * 2 * R;
      if (canPlace(balls.map((b) => (b.n === 0 ? { ...b, on: false } : b)), px, y)) return { x: px, y };
    }
  }
  return { x, y };
}

const q = (v: number) => Math.round(v * 10000); // metres -> tenths of a mm

export function encodePool(a: PoolAction): string {
  const place = a.place ? `${q(a.place.x)},${q(a.place.y)}` : '-';
  const s = a.shot;
  return `s:${place};${Math.round(s.dx * 1e6)},${Math.round(s.dy * 1e6)};${Math.round(s.power * 1000)};${Math.round(s.side * 1000)},${Math.round(s.vert * 1000)}`;
}

export function decodePool(t: string): PoolAction {
  const m = /^s:(-|(-?\d+),(-?\d+));(-?\d+),(-?\d+);(\d+);(-?\d+),(-?\d+)$/.exec(t);
  if (!m) throw new IllegalAction(t, 'not a pool shot');
  const [, , px, py, dx, dy, pw, sd, vt] = m;
  if (Number(dx) === 0 && Number(dy) === 0) throw new IllegalAction(t, 'no aim direction');
  return {
    place: px === undefined ? null : { x: Number(px) / 10000, y: Number(py) / 10000 },
    shot: { dx: Number(dx) / 1e6, dy: Number(dy) / 1e6, power: Math.min(1000, Number(pw)) / 1000, side: Number(sd) / 1000, vert: Number(vt) / 1000 },
  };
}

/** Runs the shot and applies the rules. Returns the physics too, so a renderer can animate it. */
export function shoot(s: PoolState, text: string): { next: PoolState; sim: SimResult } {
  if (s.result) throw new IllegalAction(text, 'game is over');
  const a = decodePool(text);
  let balls = s.balls.map((b) => ({ ...b }));
  if (s.ballInHand) {
    if (!a.place) throw new IllegalAction(text, 'ball in hand: place the cue ball');
    if (s.ballInHand === 'kitchen' && a.place.x > HEAD_X) throw new IllegalAction(text, 'break from behind the head string');
    if (!canPlace(balls, a.place.x, a.place.y)) throw new IllegalAction(text, 'cue ball cannot go there');
    balls = balls.map((b) => (b.n === 0 ? { ...b, x: a.place!.x, y: a.place!.y, on: true } : b));
  } else if (a.place) throw new IllegalAction(text, 'no ball in hand');

  const legalFirst = targets({ ...s, balls });
  const sim = simulate(balls, a.shot);
  const ev = sim.events;
  const after = sim.balls.map((b) => ({ ...b }));
  const pocketedObjects = ev.pocketed.filter((n) => n !== 0);
  const isBreak = !s.broken;
  const shooter = s.turn;
  const other: Seat = shooter === 0 ? 1 : 0;

  let foul: string | null = null;
  if (ev.pocketed.includes(0)) foul = 'scratch';
  else if (ev.firstContact === null) foul = 'no ball hit';
  else if (!isBreak && !legalFirst.includes(ev.firstContact)) foul = `hit the ${ev.firstContact} first`;
  else if (!isBreak && pocketedObjects.length === 0 && !ev.railAfterContact) foul = 'no cushion after contact';

  const groups: [Group | null, Group | null] = [s.groups[0], s.groups[1]];
  const eightIn = ev.pocketed.includes(8);
  let result: PoolState['result'] = null;

  if (eightIn && isBreak) {
    const spot = freeSpot(after, TABLE.L * 0.75, TABLE.W / 2);
    const e = after.find((b) => b.n === 8)!;
    Object.assign(e, { on: true, x: spot.x, y: spot.y });
  } else if (eightIn) {
    const g = groups[shooter];
    const cleared = g !== null && remaining(balls, g).length === 0;
    result = !foul && cleared ? { winner: shooter, reason: '8-ball pocketed' } : { winner: other, reason: foul ? `8-ball pocketed on a foul (${foul})` : '8-ball pocketed early' };
  }

  if (!result && !foul && !isBreak && groups[shooter] === null) {
    const first = pocketedObjects.find((n) => groupOf(n) !== null);
    if (first !== undefined) {
      const g = groupOf(first)!;
      groups[shooter] = g;
      groups[other] = g === 'solids' ? 'stripes' : 'solids';
    }
  }

  const mine = groups[shooter];
  const kept = !result && !foul && (isBreak ? pocketedObjects.length > 0 : pocketedObjects.some((n) => mine !== null && groupOf(n) === mine));

  if (foul && !result) {
    const cue = after.find((b) => b.n === 0)!;
    if (!cue.on) {
      const spot = freeSpot(after, HEAD_X, TABLE.W / 2);
      Object.assign(cue, { on: true, x: spot.x, y: spot.y });
    }
  }

  const next: PoolState = {
    balls: after,
    turn: kept || result ? shooter : other,
    groups,
    ballInHand: foul && !result ? 'anywhere' : null,
    broken: true,
    shots: s.shots + 1,
    result,
    last: { foul, pocketed: ev.pocketed, kept },
  };
  return { next, sim };
}

export const pool: GameEngine<PoolState, string> = {
  id: 'pool',
  seats: { min: 2, max: 2 },
  init: () => ({ balls: rack(), turn: 0, groups: [null, null], ballInHand: 'kitchen', broken: false, shots: 0, result: null, last: null }),
  toAct: (s) => (s.result ? null : s.turn),
  legalActions: () => [], // continuous: any well-formed shot is legal; apply() validates placement
  apply: (s, a) => shoot(s, a).next,
  outcome: (s): Outcome => (s.result ? { over: true, winners: [s.result.winner], reason: s.result.reason } : { over: false, winners: [] }),
  encode: (a) => a,
  decode: (t) => {
    decodePool(t);
    return t;
  },
};

export { TABLE, R, simulate, rack, canPlace, POCKETS, type Ball, type Shot, type SimResult, type Frame } from './pool-physics.ts';
export const HEAD_STRING_X = HEAD_X;

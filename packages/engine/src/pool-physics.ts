// Deterministic billiards physics on a 9-foot table (2.54 m x 1.27 m playing surface).
//
// Determinism: the simulation uses only + - * / and Math.sqrt (all IEEE-754 exact-rounded), a fixed
// 1 ms step and a fixed processing order, so the same shot from the same layout gives bit-identical
// results in every browser and on the server. No trigonometry runs inside the loop.
//
// Model (standard cloth-ball model, simplified):
// - Sliding: the contact point slips; kinetic friction decelerates the ball and converts slip into roll.
// - Rolling: once slip vanishes, the ball rolls with small rolling resistance.
// - Side spin (english) decays slowly and adds tangential speed on cushion contact.
// - Ball-ball: equal masses, impulse along the line of centres (restitution 0.95, no throw).
// - Cushions: restitution 0.78 on the normal component; pockets swallow balls whose centre enters them.

export const TABLE = { L: 2.54, W: 1.27 } as const;
export const R = 0.028575; // ball radius (57.15 mm ball)
const G = 9.81;
const MU_SLIDE = 0.2;
const MU_ROLL = 0.012;
const MU_SPIN = 0.045; // decay of vertical-axis spin, rad/s^2 scale
const E_BALL = 0.95;
const E_RAIL = 0.78;
const ENGLISH_RAIL = 0.35;
const DT = 0.001;
const MAX_T = 25;
export const FRAME_EVERY = 16; // record a frame every 16 ms (~60 fps)

const CORNER_MOUTH = 0.115; // corner pocket opening measured along each rail from the corner
const SIDE_MOUTH = 0.068; // half-width of side pocket opening
export const POCKETS: readonly [number, number, number][] = [
  // x, y, capture radius
  [-0.012, -0.012, 0.062],
  [TABLE.L / 2, -0.03, 0.055],
  [TABLE.L + 0.012, -0.012, 0.062],
  [-0.012, TABLE.W + 0.012, 0.062],
  [TABLE.L / 2, TABLE.W + 0.03, 0.055],
  [TABLE.L + 0.012, TABLE.W + 0.012, 0.062],
];

export interface Ball {
  n: number; // 0 = cue ball, 1-15 object balls
  x: number;
  y: number;
  on: boolean; // false once pocketed
}

export interface Shot {
  dx: number; // aim direction (need not be normalised)
  dy: number;
  power: number; // 0..1
  side: number; // horizontal tip offset, -0.5..0.5 (units of R; + = right english)
  vert: number; // vertical tip offset, -0.5..0.5 (+ = follow, - = draw)
}

export interface SimEvents {
  firstContact: number | null; // object ball first struck by the cue ball
  railAfterContact: boolean; // any ball touched a cushion after first contact
  railsTouched: number; // number of cushion contacts, total
  pocketed: number[]; // in order
}

export interface Frame {
  t: number;
  p: number[]; // x, y per ball, in input order (NaN when off the table)
  w: number[]; // wx, wy, wz per ball, for rendering rotation
}

export interface SimResult {
  balls: Ball[];
  events: SimEvents;
  frames: Frame[];
  duration: number;
}

interface Body {
  n: number;
  on: boolean;
  x: number; y: number;
  vx: number; vy: number;
  wx: number; wy: number; wz: number;
}

export const maxSpeed = 7.5; // m/s at power 1

function inMouth(x: number, y: number): boolean {
  const nearX0 = x < CORNER_MOUTH, nearXL = x > TABLE.L - CORNER_MOUTH;
  const nearY0 = y < CORNER_MOUTH, nearYW = y > TABLE.W - CORNER_MOUTH;
  if ((nearX0 || nearXL) && (nearY0 || nearYW)) return true;
  const dxs = x - TABLE.L / 2;
  return dxs > -SIDE_MOUTH && dxs < SIDE_MOUTH;
}

export function simulate(start: readonly Ball[], shot: Shot): SimResult {
  const bodies: Body[] = start.map((b) => ({ n: b.n, on: b.on, x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 }));
  const cue = bodies.find((b) => b.n === 0)!;
  const len = Math.sqrt(shot.dx * shot.dx + shot.dy * shot.dy) || 1;
  const ux = shot.dx / len, uy = shot.dy / len;
  const p = Math.min(1, Math.max(0, shot.power));
  const V = 0.25 + p * (maxSpeed - 0.25);
  const side = Math.min(0.5, Math.max(-0.5, shot.side));
  const vert = Math.min(0.5, Math.max(-0.5, shot.vert));
  cue.vx = V * ux;
  cue.vy = V * uy;
  // Tip offset b (vertical) gives roll spin 5*V*b/(2R) about the axis perpendicular to the shot;
  // b = 0.4 is natural roll, b < 0 is draw. Side offset gives vertical-axis spin.
  const k = (5 * V) / (2 * R);
  cue.wy = k * vert * ux;
  cue.wx = -k * vert * uy;
  cue.wz = -k * side;

  const ev: SimEvents = { firstContact: null, railAfterContact: false, railsTouched: 0, pocketed: [] };
  const frames: Frame[] = [];
  const snap = (t: number) =>
    frames.push({
      t,
      p: bodies.flatMap((b) => (b.on ? [b.x, b.y] : [NaN, NaN])),
      w: bodies.flatMap((b) => [b.wx, b.wy, b.wz]),
    });
  snap(0);

  let step = 0;
  for (; step * DT < MAX_T; step++) {
    let moving = false;
    // 1. Integrate each ball: friction and motion.
    for (const b of bodies) {
      if (!b.on) continue;
      // Contact-point slip: u = v + w x (0,0,-R)
      const sx = b.vx - R * b.wy;
      const sy = b.vy + R * b.wx;
      const slip = Math.sqrt(sx * sx + sy * sy);
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      // Friction removes slip at 3.5 * mu * g per second; snap to rolling instead of overshooting.
      if (slip > 3.5 * MU_SLIDE * G * DT) {
        const ax = (-MU_SLIDE * G * sx) / slip;
        const ay = (-MU_SLIDE * G * sy) / slip;
        b.vx += ax * DT;
        b.vy += ay * DT;
        // Torque from friction: dw = (5 / 2R) * (Fy, -Fx) / m
        b.wx += ((5 / (2 * R)) * ay) * DT;
        b.wy += ((5 / (2 * R)) * -ax) * DT;
        moving = true;
      } else if (speed > 1e-3) {
        if (slip > 0) {
          // Finish the slide: keep the momentum-conserving rolling speed, then roll.
          const rx = (5 * b.vx + 2 * R * b.wy) / 7, ry = (5 * b.vy - 2 * R * b.wx) / 7;
          b.vx = rx; b.vy = ry;
        }
        const dec = MU_ROLL * G * DT;
        const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        const ns = sp > dec ? sp - dec : 0;
        b.vx = (b.vx / sp) * ns;
        b.vy = (b.vy / sp) * ns;
        b.wy = b.vx / R;
        b.wx = -b.vy / R;
        moving = true;
      } else {
        b.vx = 0; b.vy = 0; b.wx = 0; b.wy = 0;
      }
      if (b.wz !== 0) {
        const d = MU_SPIN * G * DT * (1 / R);
        b.wz = b.wz > d ? b.wz - d : b.wz < -d ? b.wz + d : 0;
        if (b.wz !== 0) moving = true;
      }
      b.x += b.vx * DT;
      b.y += b.vy * DT;
    }

    // 2. Ball-ball collisions, in index order.
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.on) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (!c.on) continue;
        const dx = c.x - a.x, dy = c.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R) continue;
        const d = Math.sqrt(d2) || 1e-9;
        const nx = dx / d, ny = dy / d;
        const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
        if (rel > 0) {
          const jn = ((1 + E_BALL) / 2) * rel;
          a.vx -= jn * nx; a.vy -= jn * ny;
          c.vx += jn * nx; c.vy += jn * ny;
          if (ev.firstContact === null && (a.n === 0 || c.n === 0)) ev.firstContact = a.n === 0 ? c.n : a.n;
        }
        // Separate overlapping balls symmetrically.
        const push = (2 * R - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        c.x += nx * push; c.y += ny * push;
      }
    }

    // 3. Pockets and cushions.
    for (const b of bodies) {
      if (!b.on) continue;
      let gone = false;
      for (const [px, py, pr] of POCKETS) {
        const dx = b.x - px, dy = b.y - py;
        if (dx * dx + dy * dy < pr * pr) { gone = true; break; }
      }
      if (!gone && (b.x < -0.05 || b.x > TABLE.L + 0.05 || b.y < -0.05 || b.y > TABLE.W + 0.05)) gone = true;
      if (gone) {
        b.on = false;
        b.vx = b.vy = b.wx = b.wy = b.wz = 0;
        ev.pocketed.push(b.n);
        continue;
      }
      if (inMouth(b.x, b.y)) continue; // inside a pocket opening: no cushion
      let hit = false;
      if (b.x < R && b.vx < 0) { b.x = R; b.vx = -b.vx * E_RAIL; b.vy += ENGLISH_RAIL * R * b.wz; hit = true; }
      else if (b.x > TABLE.L - R && b.vx > 0) { b.x = TABLE.L - R; b.vx = -b.vx * E_RAIL; b.vy -= ENGLISH_RAIL * R * b.wz; hit = true; }
      if (b.y < R && b.vy < 0) { b.y = R; b.vy = -b.vy * E_RAIL; b.vx -= ENGLISH_RAIL * R * b.wz; hit = true; }
      else if (b.y > TABLE.W - R && b.vy > 0) { b.y = TABLE.W - R; b.vy = -b.vy * E_RAIL; b.vx += ENGLISH_RAIL * R * b.wz; hit = true; }
      if (hit) {
        b.wz *= 0.6;
        ev.railsTouched++;
        if (ev.firstContact !== null) ev.railAfterContact = true;
      }
    }

    if ((step + 1) % FRAME_EVERY === 0) snap((step + 1) * DT);
    if (!moving && step > 0) break;
  }
  snap((step + 1) * DT);
  return {
    balls: bodies.map((b) => ({ n: b.n, x: b.x, y: b.y, on: b.on })),
    events: ev,
    frames,
    duration: (step + 1) * DT,
  };
}

/** Standard rack: apex on the foot spot, 8 in the centre, one solid and one stripe in the back corners. */
export function rack(): Ball[] {
  const footX = TABLE.L * 0.75, cy = TABLE.W / 2;
  const rows = [[1], [9, 2], [10, 8, 3], [4, 11, 12, 5], [7, 14, 6, 15, 13]];
  const gap = 2 * R + 0.0002;
  const dx = gap * 0.8660254037844386; // sqrt(3)/2, a constant (no trig at runtime)
  const balls: Ball[] = [{ n: 0, x: TABLE.L * 0.25, y: cy, on: true }];
  rows.forEach((row, i) =>
    row.forEach((n, j) => balls.push({ n, x: footX + i * dx, y: cy + (j - (row.length - 1) / 2) * gap, on: true })),
  );
  return balls;
}

/** Can the cue ball be placed at (x, y)? Inside the cushions and not touching another ball. */
export function canPlace(balls: readonly Ball[], x: number, y: number): boolean {
  if (x < R || x > TABLE.L - R || y < R || y > TABLE.W - R) return false;
  return balls.every((b) => b.n === 0 || !b.on || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) >= 4 * R * R);
}

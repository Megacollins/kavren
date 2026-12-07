// Rooms, quick match and authoritative play.
// The server owns every match: it validates each action with the game engine, applies it, runs the
// clocks, and broadcasts the redacted state. Players reconnect into the same seat with their token.
// Each match commits to its random seed up front (sha256 published at start) and reveals it at the end,
// so anyone can check that the dice were fixed before the first roll.

import { createHash, randomBytes } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { IllegalAction, naijaSide, ratingKey } from '@kavren/engine';
import { ADAPTERS, adapterFor, type Adapter } from './games.ts';
import { newId, type Game, type Store, type User } from './store.ts';

const ABANDON_MS = Number(process.env.ABANDON_MS ?? 90_000);
// Before a private game starts. The host often leaves the browser to send the invite, so their seat is kept longer.
const HOST_AWAY_MS = Number(process.env.HOST_AWAY_MS ?? 30 * 60_000);
const GUEST_AWAY_MS = Number(process.env.GUEST_AWAY_MS ?? 2 * 60_000);
const NO_SHOW_MS = Number(process.env.NO_SHOW_MS ?? 10 * 60_000);
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

interface Seat {
  user: User;
  connected: boolean;
  goneSince: number | null;
}

export interface Room {
  code: string;
  matchId: string;
  game: Game;
  config: any;
  rated: boolean;
  seats: (Seat | null)[];
  host: string;
  status: 'lobby' | 'playing' | 'over';
  state: any;
  actions: string[];
  seed: string;
  seedHash: string;
  startedAt: Date | null;
  clocks: number[]; // ms remaining per seat (game clock) or for the current turn (turn clock)
  turnStartedAt: number;
  timer: NodeJS.Timeout | null;
  result: { winners: number[]; reason: string; ratingDelta?: Record<string, number> | null } | null;
  /** Tournament rooms: seats are reserved for these users, in seat order. */
  reserved: string[] | null;
  createdAt: number;
  meta: { tournamentId: number; round: number; index: number } | null;
}

const ad = (r: Room): Adapter => adapterFor(r.game, r.config);

function seatLabels(r: Room): string[] {
  if (r.game === 'chess') return ['White', 'Black'];
  if (r.game === 'checkers') return (r.config.ruleset ?? 'english') === 'english' ? ['Red', 'White'] : ['White', 'Black'];
  if (r.game === 'ludo') {
    const n = r.config.players;
    if (r.config.ruleset === 'naija') return Array.from({ length: n }, (_, seat) => naijaSide(n, seat));
    const c = n === 2 ? ['Red', 'Yellow'] : n === 3 ? ['Red', 'Green', 'Yellow'] : ['Red', 'Green', 'Yellow', 'Blue'];
    return c;
  }
  const g = r.state?.groups as (string | null)[] | undefined;
  return [0, 1].map((i) => {
    const group = g?.[i];
    if (group) return group === 'solids' ? 'Solids' : 'Stripes';
    return i === 0 && !r.state?.broken ? 'Breaks' : 'Open table';
  });
}

export class Lobby {
  io: Server;
  store: Store;
  rooms = new Map<string, Room>();
  queues = new Map<string, { user: User; socket: Socket }[]>(); // one per rating key, so rulesets never mix
  sockets = new Map<string, Set<Socket>>(); // userId -> sockets
  /** Called once a match is over and stored. */
  onEnd: ((room: Room) => void) | null = null;

  constructor(io: Server, store: Store) {
    this.io = io;
    this.store = store;
  }

  private code() {
    for (;;) {
      const b = randomBytes(6);
      const c = Array.from(b, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
      if (!this.rooms.has(c)) return c;
    }
  }

  create(user: User, game: Game, rawConfig: any, rated = false): Room {
    const a = ADAPTERS[game];
    const config = a.config(rawConfig, rated);
    const seed = randomBytes(32).toString('hex');
    const room: Room = {
      code: this.code(),
      matchId: newId(),
      game,
      config,
      rated,
      seats: Array.from({ length: a.seats(config) }, () => null),
      host: user.id,
      status: 'lobby',
      state: null,
      actions: [],
      seed,
      seedHash: createHash('sha256').update(seed).digest('hex'),
      startedAt: null,
      clocks: [],
      turnStartedAt: 0,
      timer: null,
      result: null,
      reserved: null,
      createdAt: Date.now(),
      meta: null,
    };
    this.rooms.set(room.code, room);
    this.sit(room, user);
    return room;
  }

  /** A room whose seats belong to given players; it starts when all of them are connected. */
  createReserved(game: Game, users: User[], meta: Room['meta']): Room {
    const a = ADAPTERS[game];
    const seed = randomBytes(32).toString('hex');
    const room: Room = {
      code: this.code(), matchId: newId(), game, config: a.config({ players: users.length }), rated: false,
      seats: users.map((user) => ({ user, connected: false, goneSince: null })),
      host: users[0].id, status: 'lobby', state: null, actions: [], seed,
      seedHash: createHash('sha256').update(seed).digest('hex'), startedAt: null, clocks: [], turnStartedAt: 0,
      timer: null, result: null, reserved: users.map((u) => u.id), createdAt: Date.now(), meta,
    };
    this.rooms.set(room.code, room);
    for (const u of users) for (const s of this.sockets.get(u.id) ?? []) {
      s.join(room.code);
      room.seats.find((x) => x!.user.id === u.id)!.connected = true;
    }
    if (room.seats.every((s) => s!.connected)) this.start(room);
    this.broadcast(room);
    return room;
  }

  /** Takes a free seat (or the seat already held). Returns the seat index or -1 if full. */
  sit(room: Room, user: User): number {
    const mine = room.seats.findIndex((s) => s?.user.id === user.id);
    if (mine >= 0) {
      room.seats[mine]!.connected = true;
      room.seats[mine]!.goneSince = null;
      if (room.status === 'lobby' && room.seats.every((s) => s?.connected)) this.start(room);
      return mine;
    }
    if (room.status !== 'lobby' || room.reserved) return -1;
    const free = room.seats.findIndex((s) => s === null);
    if (free < 0) return -1;
    room.seats[free] = { user, connected: true, goneSince: null };
    if (room.seats.every((s) => s?.connected)) this.start(room); // otherwise it starts when the missing player returns
    return free;
  }

  leaveLobby(room: Room, userId: string) {
    if (room.status !== 'lobby' || room.reserved) return;
    const i = room.seats.findIndex((s) => s?.user.id === userId);
    if (i >= 0) room.seats[i] = null;
    if (room.seats.every((s) => s === null)) this.rooms.delete(room.code);
    else this.broadcast(room);
  }

  start(room: Room) {
    const a = ad(room);
    room.state = a.engine.init(room.config, room.seed);
    room.status = 'playing';
    room.startedAt = new Date();
    room.seats.forEach((s) => { if (s) s.goneSince = null; });
    room.clocks = a.clock.kind === 'game' ? room.seats.map(() => a.clock.kind === 'game' ? a.clock.baseMs : 0) : [];
    room.turnStartedAt = Date.now();
    this.arm(room);
  }

  /** Apply a player's action. Throws IllegalAction with a reason for anything not allowed. */
  act(room: Room, userId: string, text: string, seq: number) {
    if (room.status !== 'playing') throw new IllegalAction(text, 'match is not in progress');
    if (seq !== room.actions.length) throw new IllegalAction(text, 'out of date, refresh');
    const a = ad(room);
    const seat = a.engine.toAct(room.state);
    if (seat === null || room.seats[seat]?.user.id !== userId) throw new IllegalAction(text, 'not your turn');
    this.apply(room, text);
  }

  private apply(room: Room, text: string) {
    const a = ad(room);
    const mover = a.engine.toAct(room.state)!;
    const now = Date.now();
    if (a.clock.kind === 'game') {
      room.clocks[mover] -= now - room.turnStartedAt;
      if (room.clocks[mover] <= 0) return this.end(room, [this.other(room, mover)], 'time');
    }
    room.state = a.engine.apply(room.state, a.engine.decode(text));
    room.actions.push(text);
    if (a.clock.kind === 'game' && a.engine.toAct(room.state) !== mover) room.clocks[mover] += a.clock.incMs;
    room.turnStartedAt = now;
    const out = a.engine.outcome(room.state);
    if (out.over) return this.end(room, out.winners, out.reason ?? 'game over');
    this.arm(room);
    this.broadcast(room, text);
  }

  private other(room: Room, seat: number) {
    return seat === 0 ? 1 : 0;
  }

  /** (Re)starts the timer for whoever must act now. */
  private arm(room: Room) {
    if (room.timer) clearTimeout(room.timer);
    const a = ad(room);
    const seat = a.engine.toAct(room.state);
    if (seat === null) return;
    const ms = a.clock.kind === 'game' ? room.clocks[seat] : a.clock.limitMs;
    room.timer = setTimeout(() => this.timeout(room, seat), Math.max(0, ms));
  }

  private timeout(room: Room, seat: number) {
    if (room.status !== 'playing' || ad(room).engine.toAct(room.state) !== seat) return;
    const a = ad(room);
    if (a.clock.kind === 'turn' && a.clock.onTimeout === 'auto' && a.auto) {
      try {
        this.apply(room, a.auto(room.state));
      } catch {
        /* engine rejected: leave it */
      }
      return;
    }
    if (a.clock.kind === 'game') room.clocks[seat] = 0;
    this.end(room, room.seats.length === 2 ? [this.other(room, seat)] : [], 'time');
  }

  resign(room: Room, userId: string) {
    if (room.status !== 'playing') return;
    const seat = room.seats.findIndex((s) => s?.user.id === userId);
    if (seat < 0) return;
    if (room.seats.length === 2) this.end(room, [this.other(room, seat)], 'resignation');
    else this.end(room, [], 'resignation'); // multi-seat (Ludo): the match ends without a winner
  }

  /** Called periodically: a player gone too long loses (two-player games). */
  sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status === 'over' && room.timer === null && now - (room.startedAt?.getTime() ?? now) > 6 * 3600_000) this.rooms.delete(room.code);
      if (room.status === 'lobby' && room.reserved && now - room.createdAt > NO_SHOW_MS) {
        const here = room.seats.flatMap((s, i) => (s?.connected ? [i] : []));
        this.end(room, here.length === 1 ? here : [], here.length === 1 ? 'opponent did not show' : 'nobody showed');
        continue;
      }
      if (room.status === 'lobby' && !room.reserved)
        for (const s of [...room.seats]) if (s?.goneSince && now - s.goneSince > (s.user.id === room.host ? HOST_AWAY_MS : GUEST_AWAY_MS)) this.leaveLobby(room, s.user.id);
      if (room.status !== 'playing' || room.seats.length !== 2) continue;
      room.seats.forEach((s, i) => {
        if (s && !s.connected && s.goneSince && now - s.goneSince > ABANDON_MS) this.end(room, [this.other(room, i)], 'abandoned');
      });
    }
  }

  private async end(room: Room, winners: number[], reason: string) {
    if (room.status === 'over') return;
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.status = 'over';
    room.result = { winners, reason };
    this.broadcast(room);
    try {
      const delta = await this.store.finishMatch({
        id: room.matchId, game: room.game, config: room.config, rated: room.rated,
        players: room.seats.map((s, seat) => ({ userId: s!.user.id, name: s!.user.name, seat })),
        actions: room.actions, seed: room.seed, seedHash: room.seedHash, winners, reason, startedAt: room.startedAt ?? new Date(),
      });
      room.result.ratingDelta = delta;
    } catch (e) {
      console.error('could not store match', room.matchId, e);
    }
    this.broadcast(room);
    try {
      this.onEnd?.(room);
    } catch (e) {
      console.error('onEnd failed', room.code, e);
    }
  }

  // ----- quick match -----
  enqueue(user: User, socket: Socket, game: Game, ruleset?: string) {
    const raw = { players: 2, ruleset };
    const key = ratingKey(game, raw);
    this.dequeue(user.id);
    if (!this.queues.has(key)) this.queues.set(key, []);
    const q = this.queues.get(key)!;
    const opp = q.shift();
    if (!opp) {
      q.push({ user, socket });
      return null;
    }
    const room = this.create(opp.user, game, raw, true);
    this.sit(room, user);
    for (const s of [opp.socket, socket]) {
      s.join(room.code);
      s.emit('match:found', { code: room.code, game });
    }
    this.broadcast(room);
    return room;
  }

  dequeue(userId: string) {
    for (const list of this.queues.values()) {
      const i = list.findIndex((x) => x.user.id === userId);
      if (i >= 0) list.splice(i, 1);
    }
  }

  // ----- presence -----
  connected(user: User, socket: Socket) {
    if (!this.sockets.has(user.id)) this.sockets.set(user.id, new Set());
    this.sockets.get(user.id)!.add(socket);
  }

  disconnected(user: User, socket: Socket) {
    const set = this.sockets.get(user.id);
    set?.delete(socket);
    if (set && set.size) return;
    this.dequeue(user.id);
    for (const room of this.rooms.values()) {
      const seat = room.seats.find((s) => s?.user.id === user.id);
      if (!seat) continue;
      if (room.status !== 'over') {
        seat.connected = false;
        seat.goneSince = Date.now();
        this.broadcast(room);
      }
    }
  }

  // ----- views -----
  snapshot(room: Room, lastAction?: string) {
    const a = ad(room);
    const toAct = room.state ? a.engine.toAct(room.state) : null;
    const now = Date.now();
    const clocks =
      room.status !== 'playing' ? room.clocks
        : a.clock.kind === 'game' ? room.clocks.map((ms, i) => (i === toAct ? ms - (now - room.turnStartedAt) : ms))
          : [Math.max(0, a.clock.limitMs - (now - room.turnStartedAt))];
    return {
      code: room.code,
      matchId: room.matchId,
      game: room.game,
      config: room.config,
      rated: room.rated,
      status: room.status,
      host: room.host,
      seats: room.seats.map((s) => (s ? { id: s.user.id, name: s.user.name, avatar: s.user.avatar, connected: s.connected } : null)),
      state: room.state ? a.view(room.state) : null,
      toAct,
      seatLabels: seatLabels(room),
      seq: room.actions.length,
      lastAction: lastAction ?? room.actions[room.actions.length - 1] ?? null,
      clock: { kind: a.clock.kind, ms: clocks, at: now },
      seedHash: room.seedHash,
      seed: room.status === 'over' ? room.seed : null,
      result: room.result,
      tournament: room.meta,
    };
  }

  broadcast(room: Room, lastAction?: string) {
    this.io.to(room.code).emit('room:update', this.snapshot(room, lastAction));
  }
}

// HTTP API + Socket.IO on one port.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import { IllegalAction } from '@kavren/engine';
import { openDb } from './db.ts';
import { Store, GAMES, cleanName, type Game, type User } from './store.ts';
import { Lobby } from './rooms.ts';
import { Tournaments } from './tournaments.ts';
import { League, leagueMatch } from './league.ts';
import { rulesetProblem } from './games.ts';
import { ratingKey } from '@kavren/engine';
import { CircuitStats } from './circuit-stats.ts';
import { CommunityCircuits } from './circuits.ts';
import { timingSafeEqual } from 'node:crypto';

export async function startServer(port = Number(process.env.PORT ?? 3241)) {
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3240').split(',');
  const db = await openDb();
  const store = new Store(db);

  const http = createServer((req, res) => route(req, res).catch((e) => send(res, 500, { error: String(e?.message ?? e) })));
  const io = new Server(http, { cors: { origin: origins }, pingInterval: 10_000, pingTimeout: 8_000 });
  const lobby = new Lobby(io, store);
  const sweeper = setInterval(() => lobby.sweep(), 5_000);
  const tournaments = Tournaments.fromEnv(db, lobby);
  if (tournaments) await tournaments.init();
  const community = new CommunityCircuits(db);
  await community.init();
  await League.schema(db);
  const circuitStats = new CircuitStats(db, community.pc);
  await circuitStats.init();
  const league = League.fromEnv(db, tournaments);
  league?.run();
  const adminToken = process.env.ADMIN_TOKEN ?? '';
  const isAdmin = (req: IncomingMessage) => {
    const got = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    const want = Buffer.from(adminToken);
    return adminToken.length >= 24 && got.length === want.length && timingSafeEqual(got, want);
  };
  const big = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));

  function send(res: ServerResponse, status: number, body: unknown, req?: IncomingMessage) {
    const origin = req?.headers.origin;
    res.writeHead(status, {
      'content-type': 'application/json',
      ...(origin && origins.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    });
    res.end(JSON.stringify(body));
  }

  async function body(req: IncomingMessage) {
    let b = '';
    for await (const c of req) {
      b += c;
      if (b.length > 10_000) throw new Error('body too large');
    }
    return b ? JSON.parse(b) : {};
  }

  const auth = (req: IncomingMessage) => store.userByToken((req.headers.authorization ?? '').replace(/^Bearer /, ''));

  async function route(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x');
    const p = url.pathname;
    if (req.method === 'OPTIONS') {
      const origin = req.headers.origin;
      res.writeHead(204, origin && origins.includes(origin)
        ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,PATCH', 'access-control-allow-headers': 'content-type,authorization', vary: 'Origin' }
        : {});
      return void res.end();
    }
    if (p === '/health') return send(res, 200, { ok: true }, req);
    // ----- circuit league, circuit history, totals -----
    if (p === '/api/stats' && req.method === 'GET') return send(res, 200, await circuitStats.totals(), req);
    if (p === '/api/circuits/stats' && req.method === 'GET') return send(res, 200, await circuitStats.all(), req);
    let c = /^\/api\/circuits\/(\d{1,9})(\/plays)?$/.exec(p);
    if (c && !c[2] && req.method === 'GET') {
      const h = await circuitStats.history(Number(c[1]));
      return h ? send(res, 200, h, req) : send(res, 404, { error: 'no such circuit' }, req);
    }
    if (c && c[2] && req.method === 'POST') {
      try {
        const who = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
        return send(res, 200, await circuitStats.played(Number(c[1]), String((await body(req)).result), who), req);
      } catch (e) {
        return send(res, 400, { error: (e as Error).message }, req);
      }
    }
    c = /^\/api\/leagues\/matches\/([\w-]{3,40})$/.exec(p);
    if (c && req.method === 'GET') {
      const x = await leagueMatch(db, c[1]);
      return x ? send(res, 200, x, req) : send(res, 404, { error: 'no such league game, or it has not been played yet' }, req);
    }
    if (p.startsWith('/api/leagues') || p.startsWith('/api/admin/leagues')) {
      if (!league) return send(res, 503, { error: 'The Circuit League is not configured on this server.' }, req);
      try {
        if (p === '/api/leagues' && req.method === 'GET') return send(res, 200, { contract: league.address, leagues: await league.list() }, req);
        if (p === '/api/admin/leagues' && req.method === 'POST') {
          if (!isAdmin(req)) return send(res, 403, { error: 'admin only' }, req);
          const b = await body(req);
          return send(res, 200, await league.create(b.game, new Date(Date.now() + Number(b.minutes) * 60_000), undefined, b.ruleset), req);
        }
        const m = /^\/api\/leagues\/(\d+)(\/typed-data|\/enter)?$/.exec(p);
        if (m && !m[2] && req.method === 'GET') {
          const x = await league.get(Number(m[1]));
          return x ? send(res, 200, { contract: league.address, ...x }, req) : send(res, 404, { error: 'no such league' }, req);
        }
        if (m && m[2] === '/typed-data' && req.method === 'GET') {
          const deadline = Math.floor(Date.now() / 1000) + 900;
          return send(res, 200, big({ deadline, typedData: league.typedData(Number(m[1]), Number(url.searchParams.get('circuit')), deadline) }), req);
        }
        if (m && m[2] === '/enter' && req.method === 'POST') {
          const b = await body(req);
          return send(res, 200, await league.enter(Number(m[1]), Number(b.circuit), Number(b.deadline), b.signature), req);
        }
        return send(res, 404, { error: 'not found' }, req);
      } catch (e) {
        return send(res, 400, { error: (e as Error).message.split('\n')[0] }, req);
      }
    }

    // ----- community circuits (Circuit Studio) -----
    if (p === '/api/circuits' && req.method === 'GET') return send(res, 200, await community.list(url.searchParams.get('game') ?? undefined), req);
    if (p === '/api/circuits' && req.method === 'POST') {
      const u = await auth(req);
      if (!u) return send(res, 401, { error: 'not signed in' }, req);
      try {
        return send(res, 200, await community.register(u, await body(req)), req);
      } catch (e: any) {
        return send(res, 400, { error: String(e?.message ?? e) }, req);
      }
    }
    if (p === '/api/studio/faucet' && req.method === 'GET') {
      if (!tournaments) return send(res, 200, { available: 0 }, req);
      return send(res, 200, { available: Number(await tournaments.faucetBalance().catch(() => 0n)), organizer: tournaments.organizer }, req);
    }
    if (p === '/api/studio/faucet' && req.method === 'POST') {
      const u = await auth(req);
      if (!u) return send(res, 401, { error: 'not signed in' }, req);
      if (!tournaments) return send(res, 503, { error: 'The transistor faucet is not configured on this server.' }, req);
      const b = await body(req);
      if (!/^0x[0-9a-fA-F]{40}$/.test(b.address ?? '')) return send(res, 400, { error: 'bad address' }, req);
      try {
        return send(res, 200, await tournaments.giveTransistors(u, b.address, Number(b.amount)), req);
      } catch (e: any) {
        return send(res, 400, { error: String(e?.shortMessage ?? e?.message ?? e) }, req);
      }
    }
    // ----- tournaments -----
    if (p === '/api/tournaments/config') return send(res, 200, tournaments ? { enabled: true, contract: tournaments.address, organizer: tournaments.organizer, chainId: 196 } : { enabled: false }, req);
    if (p.startsWith('/api/tournaments') || p.startsWith('/api/admin/tournaments')) {
      if (!tournaments) return send(res, 503, { error: 'Tournaments are not configured on this server.' }, req);
      try {
        if (p === '/api/tournaments' && req.method === 'GET') return send(res, 200, await tournaments.list(), req);
        let t = /^\/api\/tournaments\/(\d+)$/.exec(p);
        if (t && req.method === 'GET') {
          const x = await tournaments.get(Number(t[1]));
          return x ? send(res, 200, big(x), req) : send(res, 404, { error: 'no such tournament' }, req);
        }
        t = /^\/api\/tournaments\/(\d+)\/records\/(\d+)\/(\d+)$/.exec(p);
        if (t && req.method === 'GET') {
          const pre = await tournaments.record(Number(t[1]), Number(t[2]), Number(t[3]));
          if (!pre) return send(res, 404, { error: 'no record' }, req);
          const origin = req.headers.origin;
          res.writeHead(200, { 'content-type': 'application/json', ...(origin && origins.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}) });
          return void res.end(pre); // the exact bytes whose keccak256 is on chain
        }
        t = /^\/api\/tournaments\/(\d+)\/typed-data$/.exec(p);
        if (t && req.method === 'GET') {
          const u = await auth(req);
          if (!u) return send(res, 401, { error: 'not signed in' }, req);
          const addr = url.searchParams.get('address') ?? '';
          if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return send(res, 400, { error: 'bad address' }, req);
          const deadline = Math.floor(Date.now() / 1000) + 15 * 60;
          return send(res, 200, big({ deadline, typedData: tournaments.typedData(Number(t[1]), addr as `0x${string}`, u.id, deadline) }), req);
        }
        t = /^\/api\/tournaments\/(\d+)\/register$/.exec(p);
        if (t && req.method === 'POST') {
          const u = await auth(req);
          if (!u) return send(res, 401, { error: 'not signed in' }, req);
          const b = await body(req);
          if (!/^0x[0-9a-fA-F]{40}$/.test(b.address ?? '') || !/^0x[0-9a-fA-F]{130}$/.test(b.signature ?? '') || !Number.isInteger(b.deadline)) return send(res, 400, { error: 'bad registration' }, req);
          return send(res, 200, await tournaments.register(Number(t[1]), u, b.address, b.deadline, b.signature), req);
        }
        if (p === '/api/admin/tournaments' && req.method === 'POST') {
          if (!isAdmin(req)) return send(res, 403, { error: 'admin only' }, req);
          const b = await body(req);
          return send(res, 200, await tournaments.create(b.game, String(b.name ?? '').slice(0, 64), Number(b.maxPlayers), Number(b.hours)), req);
        }
        t = /^\/api\/admin\/tournaments\/(\d+)\/import$/.exec(p);
        if (t && req.method === 'POST') {
          if (!isAdmin(req)) return send(res, 403, { error: 'admin only' }, req);
          const b = await body(req);
          if (!/^0x[0-9a-f]{64}$/i.test(b.seed ?? '') || !/^0x[0-9a-f]{64}$/i.test(b.createTx ?? '')) return send(res, 400, { error: 'bad seed or tx' }, req);
          return send(res, 200, await tournaments.importFromChain(Number(t[1]), b.seed, b.createTx), req);
        }
        t = /^\/api\/admin\/tournaments\/(\d+)\/start$/.exec(p);
        if (t && req.method === 'POST') {
          if (!isAdmin(req)) return send(res, 403, { error: 'admin only' }, req);
          return send(res, 200, big(await tournaments.start(Number(t[1]))), req);
        }
      } catch (e: any) {
        return send(res, 400, { error: String(e?.shortMessage ?? e?.message ?? e) }, req);
      }
    }
    if (p === '/api/guest' && req.method === 'POST') {
      const name = cleanName((await body(req)).name);
      if (!name) return send(res, 400, { error: 'Name must be 2-20 letters, numbers, spaces, dots, dashes or underscores.' }, req);
      return send(res, 200, await store.createGuest(name), req);
    }
    if (p === '/api/me' && req.method === 'GET') {
      const u = await auth(req);
      return u ? send(res, 200, await store.profile(u.id), req) : send(res, 401, { error: 'not signed in' }, req);
    }
    if (p === '/api/me' && req.method === 'PATCH') {
      const u = await auth(req);
      if (!u) return send(res, 401, { error: 'not signed in' }, req);
      const b = await body(req);
      const name = cleanName(b.name ?? u.name);
      if (!name) return send(res, 400, { error: 'Name must be 2-20 letters, numbers, spaces, dots, dashes or underscores.' }, req);
      await store.rename(u.id, name, b.avatar);
      return send(res, 200, await store.profile(u.id), req);
    }
    let m = /^\/api\/users\/([\w-]{6,20})$/.exec(p);
    if (m && req.method === 'GET') {
      const prof = await store.profile(m[1]);
      return prof ? send(res, 200, prof, req) : send(res, 404, { error: 'no such player' }, req);
    }
    m = /^\/api\/matches\/([\w-]{6,20})$/.exec(p);
    if (m && req.method === 'GET') {
      const match = await store.match(m[1]);
      return match ? send(res, 200, match, req) : send(res, 404, { error: 'no such match' }, req);
    }
    m = /^\/api\/leaderboard\/(\w+)(?:(?::|%3A)(\w+))?$/i.exec(p);
    if (m && req.method === 'GET' && (GAMES as readonly string[]).includes(m[1])) return send(res, 200, await store.leaderboard(ratingKey(m[1], { ruleset: m[2] })), req);
    return send(res, 404, { error: 'not found' }, req);
  }

  io.use(async (socket, next) => {
    const user = await store.userByToken(socket.handshake.auth?.token);
    if (!user) return next(new Error('not signed in'));
    socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as User;
    lobby.connected(user, socket);
    // Put a reconnecting player straight back into their live rooms.
    for (const room of lobby.rooms.values()) {
      if (room.status !== 'over' && room.seats.some((s) => s?.user.id === user.id)) {
        lobby.sit(room, user);
        socket.join(room.code);
        lobby.broadcast(room);
      }
    }
    const ok = (ack: unknown, v: unknown) => typeof ack === 'function' && ack(v);
    const fail = (ack: unknown, e: unknown) => ok(ack, { error: e instanceof Error ? e.message.replace(/^illegal action \S+: /, '') : String(e) });
    const isGame = (g: unknown): g is Game => typeof g === 'string' && (GAMES as readonly string[]).includes(g);

    socket.on('room:create', (p, ack) => {
      if (!isGame(p?.game)) return fail(ack, 'unknown game');
      const no = rulesetProblem(p.game, p.config?.ruleset);
      if (no) return fail(ack, no);
      const room = lobby.create(user, p.game, p.config, false);
      socket.join(room.code);
      lobby.broadcast(room);
      ok(ack, { code: room.code });
    });
    // Look at a room without taking a seat, so a guest can read its rules first.
    socket.on('room:peek', (p, ack) => {
      const room = lobby.rooms.get(String(p?.code ?? '').toUpperCase());
      if (!room) return fail(ack, 'That room does not exist or has closed.');
      ok(ack, { seated: room.seats.some((s) => s?.user.id === user.id), snapshot: lobby.snapshot(room) });
    });
    socket.on('room:join', (p, ack) => {
      const room = lobby.rooms.get(String(p?.code ?? '').toUpperCase());
      if (!room) return fail(ack, 'That room does not exist or has closed.');
      const seat = lobby.sit(room, user);
      socket.join(room.code);
      lobby.broadcast(room);
      ok(ack, { code: room.code, seat, snapshot: lobby.snapshot(room) });
    });
    socket.on('room:leave', (p) => {
      const room = lobby.rooms.get(String(p?.code ?? ''));
      if (!room) return;
      socket.leave(room.code);
      lobby.leaveLobby(room, user.id);
    });
    socket.on('queue:join', (p, ack) => {
      if (!isGame(p?.game)) return fail(ack, 'unknown game');
      const no = rulesetProblem(p.game, p.ruleset);
      if (no) return fail(ack, no);
      const room = lobby.enqueue(user, socket, p.game, p.ruleset);
      ok(ack, { matched: !!room, code: room?.code ?? null });
    });
    socket.on('queue:leave', () => lobby.dequeue(user.id));
    socket.on('game:action', (p, ack) => {
      const room = lobby.rooms.get(String(p?.code ?? ''));
      if (!room) return fail(ack, 'no such room');
      try {
        lobby.act(room, user.id, String(p?.action ?? ''), Number(p?.seq));
        ok(ack, { ok: true });
      } catch (e) {
        if (!(e instanceof IllegalAction)) console.error(e);
        fail(ack, e);
      }
    });
    socket.on('game:resign', (p) => {
      const room = lobby.rooms.get(String(p?.code ?? ''));
      if (room) lobby.resign(room, user.id);
    });
    socket.on('disconnect', () => lobby.disconnected(user, socket));
  });

  await new Promise<void>((r) => http.listen(port, r));
  const address = http.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return {
    port: actualPort,
    lobby,
    store,
    tournaments,
    close: async () => {
      clearInterval(sweeper);
      league?.stop();
      for (const r of lobby.rooms.values()) if (r.timer) clearTimeout(r.timer);
      io.close();
      await new Promise((r) => http.close(r));
      await db.close();
    },
  };
}

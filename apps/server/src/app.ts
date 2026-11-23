// HTTP API + Socket.IO on one port.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import { IllegalAction } from '@kavren/engine';
import { openDb } from './db.ts';
import { Store, GAMES, cleanName, type Game, type User } from './store.ts';
import { Lobby } from './rooms.ts';

export async function startServer(port = Number(process.env.PORT ?? 3241)) {
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3240').split(',');
  const db = await openDb();
  const store = new Store(db);

  const http = createServer((req, res) => route(req, res).catch((e) => send(res, 500, { error: String(e?.message ?? e) })));
  const io = new Server(http, { cors: { origin: origins }, pingInterval: 10_000, pingTimeout: 8_000 });
  const lobby = new Lobby(io, store);
  const sweeper = setInterval(() => lobby.sweep(), 5_000);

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
    m = /^\/api\/leaderboard\/(\w+)$/.exec(p);
    if (m && req.method === 'GET' && (GAMES as readonly string[]).includes(m[1])) return send(res, 200, await store.leaderboard(m[1] as Game), req);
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
      const room = lobby.create(user, p.game, p.config, false);
      socket.join(room.code);
      lobby.broadcast(room);
      ok(ack, { code: room.code });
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
      const room = lobby.enqueue(user, socket, p.game);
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
    close: async () => {
      clearInterval(sweeper);
      for (const r of lobby.rooms.values()) if (r.timer) clearTimeout(r.timer);
      io.close();
      await new Promise((r) => http.close(r));
      await db.close();
    },
  };
}

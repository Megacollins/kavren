'use client';

import { io, type Socket } from 'socket.io-client';
import { SERVER } from './api';

let socket: Socket | null = null;
let forToken = '';

/** One shared connection per signed-in session; socket.io reconnects on its own. */
export function getSocket(token: string): Socket {
  if (socket && forToken === token) return socket;
  socket?.disconnect();
  forToken = token;
  socket = io(SERVER, { auth: { token }, transports: ['websocket'], reconnectionDelayMax: 4000 });
  socket.on('connect_error', (e) => {
    if (e.message === 'not signed in') window.dispatchEvent(new Event('kavren:session-invalid'));
  });
  return socket;
}

export function emitAck<T = any>(s: Socket, ev: string, payload: unknown, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    s.timeout(timeoutMs).emit(ev, payload, (err: Error | null, res: any) => {
      if (err) return reject(new Error('The game server did not answer. Check your connection.'));
      if (res?.error) return reject(new Error(res.error));
      resolve(res);
    });
  });
}

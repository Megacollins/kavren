'use client';

export const SERVER = process.env.NEXT_PUBLIC_GAME_SERVER ?? 'http://localhost:3241';

export interface Me {
  id: string;
  name: string;
  avatar: string;
}

const KEY = 'kavren-session';

export function loadSession(): { token: string; user: Me } | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: { token: string; user: Me } | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the session lives only in memory */
  }
}

export async function api<T>(path: string, init: RequestInit & { token?: string; timeoutMs?: number } = {}): Promise<T> {
  const { token, timeoutMs, ...rest } = init;
  // Writes can wait for an X Layer transaction; reads should fail soon enough to offer a retry.
  const wait = timeoutMs ?? (rest.method && rest.method !== 'GET' ? 60_000 : 15_000);
  const r = await fetch(SERVER + path, {
    ...rest,
    signal: AbortSignal.timeout(wait),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(rest.headers ?? {}) },
  }).catch((e) => {
    throw Object.assign(new Error(e?.name === 'TimeoutError' ? 'The game server took too long to answer.' : 'Could not reach the game server.'), { status: 0 });
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    // A stored session the server no longer knows (e.g. after a reset): tell the app to drop it.
    if (r.status === 401 && token && typeof window !== 'undefined') window.dispatchEvent(new Event('kavren:session-invalid'));
    throw Object.assign(new Error(r.status === 401 && token ? 'Your session expired. Pick a name to continue.' : body.error ?? `request failed (${r.status})`), { status: r.status });
  }
  return body as T;
}

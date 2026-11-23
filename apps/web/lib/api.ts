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

export async function api<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const r = await fetch(SERVER + path, {
    ...rest,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(rest.headers ?? {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error ?? `request failed (${r.status})`), { status: r.status });
  return body as T;
}

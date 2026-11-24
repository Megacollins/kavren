'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, loadSession, saveSession, type Me } from '@/lib/api';

interface Account {
  ready: boolean;
  user: Me | null;
  token: string | null;
  signIn: (name: string) => Promise<void>;
  signOut: () => void;
  update: (u: Me) => void;
  ask: () => void; // open the name dialog
}

const Ctx = createContext<Account | null>(null);
export const useAccount = () => useContext(Ctx)!;

export const AVATAR: Record<string, string> = {
  ember: '#c8452f', brass: '#d4a24c', felt: '#2b7a5c', bone: '#c9c3b6', sky: '#3b6bb0', plum: '#6b4c8a',
};

export function Avatar({ user, size = 28 }: { user: { name: string; avatar: string }; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-ink"
      style={{ width: size, height: size, background: AVATAR[user.avatar] ?? AVATAR.bone, fontSize: size * 0.42 }}
    >
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<{ token: string; user: Me } | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    setSession(loadSession());
    setReady(true);
    const invalid = () => {
      saveSession(null);
      setSession(null);
      setAsking(true);
    };
    window.addEventListener('kavren:session-invalid', invalid);
    return () => window.removeEventListener('kavren:session-invalid', invalid);
  }, []);

  const signIn = useCallback(async (name: string) => {
    const s = await api<{ token: string; user: Me }>('/api/guest', { method: 'POST', body: JSON.stringify({ name }) });
    saveSession(s);
    setSession(s);
    setAsking(false);
  }, []);

  const value: Account = {
    ready,
    user: session?.user ?? null,
    token: session?.token ?? null,
    signIn,
    signOut: () => {
      saveSession(null);
      setSession(null);
    },
    update: (user) => {
      if (!session) return;
      const s = { ...session, user };
      saveSession(s);
      setSession(s);
    },
    ask: () => setAsking(true),
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      {asking && <NameDialog onClose={() => setAsking(false)} onSubmit={signIn} />}
    </Ctx.Provider>
  );
}

function NameDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="name-title" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-surface p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr('');
          try {
            await onSubmit(name);
          } catch (x) {
            setErr((x as Error).message === 'Failed to fetch' ? 'The game server is not reachable right now.' : (x as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 id="name-title" className="display text-2xl">Pick a name</h2>
        <p className="mt-2 text-sm text-bone-2">You play as a guest on this device. No email, no wallet.</p>
        <label className="mt-5 block">
          <span className="eyebrow">Display name</span>
          <input
            ref={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            autoComplete="nickname"
            className="mt-2 w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-bone focus:border-brass"
            placeholder="2–20 characters"
          />
        </label>
        {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full border border-line-strong px-4 py-2 text-sm">Cancel</button>
          <button disabled={busy || name.trim().length < 2} className="rounded-full bg-brass px-5 py-2 text-sm font-semibold text-ink disabled:opacity-40">{busy ? 'Starting…' : 'Start playing'}</button>
        </div>
      </form>
    </div>
  );
}

/** Header account control: "Sign in" for visitors, an account menu for signed-in players. */
export function AccountChip() {
  const { ready, user, ask, signOut } = useAccount();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = wrap.current?.querySelector<HTMLElement>('[role=menuitem]');
    first?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(i + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(i - 1 + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!ready) return <span className="h-9 w-9" />;
  if (!user)
    return (
      <button type="button" onClick={ask} className="hidden rounded-full border border-line-strong px-4 py-2 text-sm text-bone hover:border-bone-2 sm:inline-flex">
        Sign in
      </button>
    );
  const item = 'block w-full rounded-lg px-3 py-2 text-left text-sm text-bone-2 outline-none hover:bg-raised hover:text-bone focus-visible:bg-raised focus-visible:text-bone';
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm hover:border-line-strong"
      >
        <Avatar user={user} />
        <span className="hidden max-w-[8rem] truncate sm:inline">{user.name}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`}><path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg>
        <span className="sr-only">Account menu</span>
      </button>
      {open && (
        <div role="menu" aria-label="Account" className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,.5)]">
          <p className="px-3 pb-2 pt-1.5 text-xs text-muted">Playing as <span className="text-bone">{user.name}</span></p>
          <Link role="menuitem" href="/home" className={item} onClick={() => setOpen(false)}>Lobby</Link>
          <Link role="menuitem" href="/profile" className={item} onClick={() => setOpen(false)}>Profile and history</Link>
          <Link role="menuitem" href="/online" className={item} onClick={() => setOpen(false)}>Play online</Link>
          <Link role="menuitem" href="/leaderboard" className={item} onClick={() => setOpen(false)}>Leaderboard</Link>
          <div className="my-1 border-t border-line" />
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              if (confirm('Sign out of this guest profile? You cannot get back into it on this device afterwards.')) signOut();
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

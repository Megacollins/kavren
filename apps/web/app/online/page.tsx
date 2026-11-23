'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAccount } from '@/components/account';
import { getSocket, emitAck } from '@/lib/socket';

const GAMES = [['pool', '8-Ball Pool'], ['chess', 'Chess'], ['checkers', 'Checkers'], ['ludo', 'Ludo']] as const;

function Lobby() {
  const { ready, user, token, ask } = useAccount();
  const router = useRouter();
  const params = useSearchParams();
  const [game, setGame] = useState<string>(params.get('game') ?? 'chess');
  const [players, setPlayers] = useState(4);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'' | 'queue' | 'create' | 'join'>('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token) return;
    const s = getSocket(token);
    const found = (m: { code: string }) => router.push(`/room/${m.code}`);
    s.on('match:found', found);
    return () => {
      s.off('match:found', found);
      if (busy === 'queue') s.emit('queue:leave');
    };
  }, [token, router, busy]);

  if (!ready) return null;
  const need = () => {
    if (!user) {
      ask();
      return false;
    }
    return true;
  };

  async function quick() {
    if (!need()) return;
    setErr('');
    setBusy('queue');
    try {
      const r = await emitAck<{ matched: boolean; code: string | null }>(getSocket(token!), 'queue:join', { game });
      if (r.matched && r.code) router.push(`/room/${r.code}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy('');
    }
  }
  async function create() {
    if (!need()) return;
    setErr('');
    setBusy('create');
    try {
      const r = await emitAck<{ code: string }>(getSocket(token!), 'room:create', { game, config: { players } });
      router.push(`/room/${r.code}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy('');
    }
  }
  function join(e: React.FormEvent) {
    e.preventDefault();
    if (!need()) return;
    const c = code.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(c)) return setErr('Room codes are 6 letters and numbers.');
    router.push(`/room/${c}`);
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Play online</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.2rem]">Find an opponent</h1>
      {!user && <p className="mt-4 text-bone-2">Online play needs a name. <button type="button" onClick={ask} className="text-brass underline underline-offset-4">Pick one</button>; no email or wallet.</p>}

      <div className="mt-8 flex flex-wrap gap-2" role="radiogroup" aria-label="Game">
        {GAMES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={game === id} onClick={() => setGame(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${game === id ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>
            {label}
          </button>
        ))}
      </div>

      {err && <p role="alert" className="mt-6 rounded-lg border border-ember/40 bg-ember/10 px-4 py-3 text-sm">{err}</p>}

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <div className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="font-semibold">Quick match</p>
          <p className="mt-2 text-sm text-bone-2">Paired with the next player looking for {game === 'ludo' ? 'a two-player Ludo game' : 'a game'}. Rated.</p>
          <div className="mt-auto pt-5">
            {busy === 'queue' ? (
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 animate-pulse rounded-full bg-brass" aria-hidden="true" />
                <span className="text-sm" role="status">Looking for an opponent…</span>
                <button type="button" className="ml-auto text-sm text-muted underline" onClick={() => { getSocket(token!).emit('queue:leave'); setBusy(''); }}>Cancel</button>
              </div>
            ) : (
              <button type="button" onClick={quick} disabled={!!busy} className="w-full rounded-full bg-brass px-4 py-2.5 text-sm font-semibold text-ink disabled:opacity-40">Find a match</button>
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="font-semibold">Private room</p>
          <p className="mt-2 text-sm text-bone-2">Get a link to send to friends. Unrated.</p>
          {game === 'ludo' && (
            <label className="mt-3 text-sm">
              Players{' '}
              <select value={players} onChange={(e) => setPlayers(Number(e.target.value))} className="ml-2 rounded-md border border-line bg-raised px-2 py-1">
                {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
          <div className="mt-auto pt-5">
            <button type="button" onClick={create} disabled={!!busy} className="w-full rounded-full border border-line-strong px-4 py-2.5 text-sm font-semibold hover:border-bone-2 disabled:opacity-40">Create room</button>
          </div>
        </div>

        <form onSubmit={join} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <p className="font-semibold">Join with a code</p>
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} placeholder="ABC234" aria-label="Room code" className="mt-3 rounded-lg border border-line bg-raised px-3 py-2.5 font-mono uppercase tracking-[0.2em] text-bone focus:border-brass" />
          <div className="mt-auto pt-5">
            <button className="w-full rounded-full border border-line-strong px-4 py-2.5 text-sm font-semibold hover:border-bone-2">Join</button>
          </div>
        </form>
      </div>
    </section>
  );
}

export default function OnlinePage() {
  return (
    <Suspense fallback={null}>
      <Lobby />
    </Suspense>
  );
}

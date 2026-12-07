'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar, useAccount } from '@/components/account';
import { useToast } from '@/components/toast';
import { getSocket, emitAck } from '@/lib/socket';
import { OnlineBoard } from '@/components/online/boards';
import type { Snapshot } from '@/components/online/types';
import { rulesetOf } from '@kavren/engine';
import { gameTitle } from '@/lib/rulesets';
import { RuleList, RulesSheet } from '@/components/ruleset-picker';

function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { ready, user, token, ask } = useAccount();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<Snapshot | null>(null); // a room with a choice of rules, before taking a seat
  const agreed = useRef(false);
  const [err, setErr] = useState('');
  const [conn, setConn] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const pending = useRef(false);
  const joinNow = useRef(() => {});

  useEffect(() => {
    if (!token) return;
    const s = getSocket(token);
    const onUpdate = (x: Snapshot) => x.code === code && setSnap(x);
    const sit = () =>
      emitAck<{ snapshot: Snapshot; seat: number }>(s, 'room:join', { code })
        .then((r) => {
          setPreview(null);
          setSnap(r.snapshot);
          setErr(r.seat < 0 && r.snapshot.status === 'lobby' ? 'This room is full.' : '');
        })
        .catch((e) => setErr(e.message));
    // Where a game has more than one set of rules, a guest reads them before taking a seat.
    const join = () =>
      agreed.current
        ? sit()
        : emitAck<{ snapshot: Snapshot; seated: boolean }>(s, 'room:peek', { code })
            .then((r) => {
              const x = r.snapshot;
              if (r.seated || x.status !== 'lobby' || x.tournament || !rulesetOf(x.game, x.config) || x.seats.every(Boolean)) return sit();
              setErr('');
              setPreview(x);
            })
            .catch((e) => setErr(e.message));
    joinNow.current = () => { agreed.current = true; sit(); };
    const up = () => { setConn('online'); join(); };
    const down = () => setConn('offline');
    s.on('room:update', onUpdate);
    s.on('connect', up);
    s.on('disconnect', down);
    if (s.connected) up();
    return () => {
      s.off('room:update', onUpdate);
      s.off('connect', up);
      s.off('disconnect', down);
    };
  }, [token, code]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const send = useCallback(
    async (action: string) => {
      if (!snap || pending.current) return;
      pending.current = true;
      try {
        await emitAck(getSocket(token!), 'game:action', { code, action, seq: snap.seq });
        setErr('');
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        pending.current = false;
      }
    },
    [snap, token, code],
  );

  if (!ready) return null;
  if (!user)
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="display text-[2.2rem]">You’re invited to a game</h1>
        <p className="mt-3 text-bone-2">Pick a name to take your seat. No email, no wallet.</p>
        <button type="button" onClick={ask} className="mt-6 rounded-full bg-brass px-6 py-3 font-semibold text-ink">Pick a name</button>
      </section>
    );
  if (!snap && preview)
    return (
      <section className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <p className="eyebrow">Room {code} · invited by {preview.seats.find((x) => x?.id === preview.host)?.name ?? 'a friend'}</p>
        <h1 className="display mt-2 text-[2.2rem] sm:text-[2.8rem]">{gameTitle(preview.game, preview.config)}</h1>
        <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface p-5 sm:p-6">
          <p className="font-semibold">Rules for this game</p>
          <div className="mt-3"><RuleList game={preview.game} config={preview.config} /></div>
        </div>
        <button type="button" onClick={() => joinNow.current()} className="mt-6 w-full rounded-full bg-brass px-6 py-3.5 font-semibold text-ink hover:bg-brass-bright">Join game</button>
        {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
        <p className="mt-3 text-center text-xs text-muted">The game starts when everyone has joined.</p>
      </section>
    );
  if (!snap)
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <p className="eyebrow">Room {code}</p>
        <p className="mt-4 text-bone-2" role="status">{err || (conn === 'offline' ? 'Connecting to the game server…' : 'Joining…')}</p>
        {err && <Link href="/home#online" className="mt-6 inline-block text-brass">Back to the lobby</Link>}
      </section>
    );

  const mySeat = snap.seats.findIndex((x) => x?.id === user.id);
  const link = typeof window !== 'undefined' ? `${window.location.origin}/room/${snap.code}` : '';
  const invite = `Play ${gameTitle(snap.game, snap.config)} with me on Kavren. Tap to join, no app needed:`;
  const away = snap.status === 'lobby' && snap.seats.every(Boolean) ? snap.seats.filter((x) => x && !x.connected).map((x) => x!.name) : [];
  const toAct = snap.toAct;
  const rules = rulesetOf(snap.game, snap.config);
  const live = snap.clock.ms.map((ms, i) => (snap.status === 'playing' && (snap.clock.kind === 'turn' || i === toAct) ? ms - (now - snap.clock.at) : ms));

  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="eyebrow">{snap.tournament ? `Tournament #${snap.tournament.tournamentId}` : snap.rated ? 'Rated match' : 'Private room'} · {snap.code}</p>
          <h1 className="display mt-2 text-[2.2rem] sm:text-[2.8rem]">{gameTitle(snap.game, snap.config)}</h1>
          {rules && (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-bone-2">
              <span>{rules.line}</span>
              <RulesSheet game={snap.game} ruleset={rules.id} rules={rules.clean(snap.config?.rules)} />
            </div>
          )}
        </div>
        {conn === 'offline' && <p role="status" className="rounded-full border border-ember/50 bg-ember/10 px-3 py-1 text-sm">Reconnecting… your seat is held.</p>}
      </div>

      {snap.status === 'lobby' && snap.tournament && (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
            <p className="font-semibold">Tournament match · round {snap.tournament.round}</p>
            <p className="mt-2 text-sm text-bone-2">The game starts as soon as both players are here. A player who has not arrived within 10 minutes forfeits.</p>
            <Link href={`/tournaments/${snap.tournament.tournamentId}`} className="mt-4 inline-block text-sm text-brass">Back to the bracket</Link>
          </div>
          <Seats snap={snap} live={live} />
        </div>
      )}

      {snap.status === 'lobby' && !snap.tournament && (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
            <p className="font-semibold">Invite friends</p>
            <p className="mt-2 text-sm text-bone-2">Send this link. You can switch apps to send it: your seat is kept for 30 minutes, and the game starts when everyone is here.</p>
            <div className="mt-4 flex gap-2">
              <input readOnly value={link} aria-label="Invite link" className="min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 py-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
              <button type="button" onClick={() => navigator.clipboard?.writeText(link).then(() => { setCopied(true); toast({ tone: 'success', text: 'Invite link copied. Send it to a friend.' }); setTimeout(() => setCopied(false), 1500); }, () => toast({ tone: 'error', text: 'Could not copy. Select the link and copy it yourself.' }))} className="rounded-full bg-brass px-4 py-2 text-sm font-semibold text-ink">
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
              <a href={`https://wa.me/?text=${encodeURIComponent(`${invite} ${link}`)}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line-strong px-4 py-2 hover:border-bone-2">WhatsApp</a>
              <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(invite)}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line-strong px-4 py-2 hover:border-bone-2">Telegram</a>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button type="button" onClick={() => navigator.share({ text: invite, url: link }).catch(() => {})} className="rounded-full border border-line-strong px-4 py-2 hover:border-bone-2">More…</button>
              )}
            </div>
            {away.length > 0 && <p role="status" className="mt-3 text-sm text-brass">Waiting for {away.join(' and ')} to come back to this page.</p>}
            <p className="mt-3 text-sm text-muted">Or share the code <span className="font-mono tracking-[0.2em] text-bone">{snap.code}</span></p>
          </div>
          <div className="space-y-6">
            <Seats snap={snap} live={live} />
            {rules && (
              <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
                <p className="mb-3 font-semibold">Rules for this game</p>
                <RuleList game={snap.game} config={snap.config} />
              </div>
            )}
          </div>
        </div>
      )}

      {snap.status !== 'lobby' && snap.state && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <div className="min-w-0">
            <OnlineBoard snap={snap} mySeat={mySeat} send={send} />
          </div>
          <aside className="space-y-4">
            {snap.status === 'over' && snap.result && <Result snap={snap} mySeat={mySeat} userId={user.id} />}
            {err && <p role="alert" className="rounded-lg border border-ember/40 bg-ember/10 px-3 py-2 text-sm">{err}</p>}
            <Seats snap={snap} live={live} />
            {snap.status === 'playing' && mySeat >= 0 && (
              <button
                type="button"
                onClick={() => confirm('Resign this game?') && getSocket(token!).emit('game:resign', { code })}
                className="w-full rounded-full border border-line-strong px-4 py-2 text-sm hover:border-ember"
              >
                Resign
              </button>
            )}
            <p className="font-mono text-[10px] leading-relaxed text-muted">
              Seed commitment {snap.seedHash.slice(0, 16)}…{snap.seed ? ` · revealed ${snap.seed.slice(0, 16)}…` : ' · revealed when the match ends'}
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}

function Seats({ snap, live }: { snap: Snapshot; live: number[] }) {
  return (
    <ul className="rounded-[var(--radius-card)] border border-line bg-surface p-2" aria-label="Players">
      {snap.seats.map((s, i) => {
        const turn = snap.status === 'playing' && snap.toAct === i;
        const ms = snap.clock.kind === 'game' ? live[i] : turn ? live[0] : null;
        return (
          <li key={i} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${turn ? 'bg-raised' : ''}`}>
            {s ? <Avatar user={s} /> : <span className="h-7 w-7 rounded-full border border-dashed border-line-strong" />}
            <span className="min-w-0 flex-1 truncate">
              {s ? s.name : <span className="text-muted">Waiting for a player…</span>}
              {s && !s.connected && <span className="ml-2 text-xs text-ember">{snap.status === 'lobby' ? 'away' : 'disconnected'}</span>}
            </span>
            <span className="text-xs text-muted">{snap.seatLabels[i]}</span>
            {ms !== null && snap.status !== 'lobby' && (
              <span className={`font-mono text-sm tabular-nums ${turn ? (ms < 20_000 ? 'text-ember' : 'text-brass') : 'text-muted'}`}>{fmt(ms)}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Result({ snap, mySeat, userId }: { snap: Snapshot; mySeat: number; userId: string }) {
  const r = snap.result!;
  const won = mySeat >= 0 && r.winners.includes(mySeat);
  const draw = r.winners.length === 0;
  const delta = r.ratingDelta?.[userId];
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <p className={`display text-2xl ${draw ? 'text-bone' : won ? 'text-win' : 'text-ember'}`}>
        {draw ? 'Draw' : mySeat < 0 ? `${snap.seats[r.winners[0]]?.name} wins` : won ? 'You win' : 'You lose'}
      </p>
      <p className="mt-1 text-sm text-bone-2">{r.reason}{delta !== undefined ? ` · rating ${delta >= 0 ? '+' : ''}${delta}` : ''}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {snap.tournament ? (
          <Link href={`/tournaments/${snap.tournament.tournamentId}`} className="rounded-full bg-brass px-4 py-2 text-sm font-semibold text-ink">Back to the bracket</Link>
        ) : (
          <Link href={`/home?game=${snap.game}${snap.config?.ruleset ? `&rules=${snap.config.ruleset}` : ''}#online`} className="rounded-full bg-brass px-4 py-2 text-sm font-semibold text-ink">Play again</Link>
        )}
        <Link href={`/replay/${snap.matchId}`} className="rounded-full border border-line-strong px-4 py-2 text-sm">Watch replay</Link>
        <Link href="/profile" className="rounded-full border border-line-strong px-4 py-2 text-sm">Your history</Link>
      </div>
    </div>
  );
}

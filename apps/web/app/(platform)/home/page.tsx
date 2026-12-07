'use client';

// The player's lobby. Every number here comes from the game server or the published circuit list;
// nothing is filled in when the data is missing.

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PERSONALITIES, PUBLISHED_CIRCUITS, stats } from '@kavren/circuits';
import { Avatar, useAccount } from '@/components/account';
import { api } from '@/lib/api';
import { getSocket, emitAck } from '@/lib/socket';
import { PoolTableArt, CheckersArt, LudoArt } from '@/components/game-art';
import { ChessBoard } from '@/components/chess-board';
import { LiveCompetition } from '@/components/live-competition';
import { LeagueTeaser } from '@/components/league-teaser';
import { GAME_NAME, Matches, type Profile } from '@/components/profile-parts';
import { rulesetOf, type RuleValues } from '@kavren/engine';
import { RuleOptions, RulesetPicker } from '@/components/ruleset-picker';
import { gameTitle, openRulesets, useRuleset } from '@/lib/rulesets';
import type { CommunityRow } from '@/components/play/community';
import { Skeleton } from '@/components/ui';

const GAMES = [
  { id: 'pool', name: '8-Ball Pool', note: '2 players · 3D table' },
  { id: 'chess', name: 'Chess', note: '2 players · clocks' },
  { id: 'checkers', name: 'Checkers', note: '2 players · English or Nigerian Draft' },
  { id: 'ludo', name: 'Ludo', note: '2 to 4 players · Classic or Naija' },
] as const;
type GameId = (typeof GAMES)[number]['id'];

function Art({ id }: { id: GameId }) {
  if (id === 'pool')
    return (
      <div className="felt flex h-full items-center justify-center p-4">
        <PoolTableArt className="w-full max-w-[300px] drop-shadow-[0_10px_18px_rgba(0,0,0,.45)]" />
      </div>
    );
  if (id === 'chess')
    return (
      <div className="flex h-full items-center justify-center bg-raised p-3">
        <div className="aspect-square h-full max-w-full"><ChessBoard fen="r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" label="Chess board" /></div>
      </div>
    );
  const Comp = id === 'checkers' ? CheckersArt : LudoArt;
  return (
    <div className="flex h-full items-center justify-center bg-raised p-3">
      <Comp className="aspect-square h-full max-w-full rounded-[8px]" />
    </div>
  );
}

export default function Lobby() {
  const { ready, user, token, ask } = useAccount();
  const [me, setMe] = useState<Profile | null>(null);
  const [meErr, setMeErr] = useState(false);

  useEffect(() => {
    if (!token) return setMe(null);
    setMeErr(false);
    api<Profile>('/api/me', { token }).then(setMe).catch(() => setMeErr(true));
  }, [token]);

  const games = me ? me.ratings.reduce((n, r) => n + r.games, 0) : 0;
  const wins = me ? me.ratings.reduce((n, r) => n + r.wins, 0) : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6">
      {/* Welcome and profile */}
      <section aria-labelledby="welcome" className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {/* Full width on phones, so ratings and the profile link wrap below instead of squeezing the name. */}
        <div className="flex min-w-0 flex-1 basis-full items-center gap-4 sm:basis-0">
        {user && <Avatar user={user} size={56} />}
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Lobby</p>
          <h1 id="welcome" className="display mt-1 break-words text-[1.7rem] leading-tight sm:text-[2.6rem]">
            {!ready ? 'Welcome' : user ? `Welcome back, ${user.name}` : 'Welcome to Kavren'}
          </h1>
          {ready && !user && (
            <p className="mt-1 text-sm text-bone-2">
              Play a friend or a circuit opponent right away. <button type="button" onClick={ask} className="text-brass underline underline-offset-4 hover:text-brass-bright">Pick a name</button> to play online, keep ratings and enter tournaments. No email or wallet.
            </p>
          )}
          {user && (
            <p className="mt-1 text-sm text-muted">
              {me ? <>{games} rated {games === 1 ? 'game' : 'games'}{games ? `, ${wins} won` : ''}</> : meErr ? 'Could not load your stats.' : 'Loading your stats…'}
            </p>
          )}
        </div>
        </div>
        {user && me && me.ratings.length > 0 && (
          <ul aria-label="Your ratings" className="flex flex-wrap gap-2">
            {me.ratings.map((r) => (
              <li key={r.game}>
                <span className="flex items-baseline gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm">
                  <span className="text-bone-2">{gameTitle(r.game)}</span>
                  <span className="font-mono text-bone">{r.rating}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {user && <Link href="/profile" className="text-sm text-brass hover:text-brass-bright">Your profile →</Link>}
      </section>

      {/* Games */}
      <section aria-labelledby="games-h" className="mt-8">
        <h2 id="games-h" className="sr-only">Games</h2>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {GAMES.map((g) => (
            <li key={g.id}>
              <Link href={`/play/${g.id}`} className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface transition-colors hover:border-brass/70 focus-visible:border-brass">
                <div className="aspect-[4/3] overflow-hidden"><Art id={g.id} /></div>
                <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
                  <span className="flex items-center justify-between gap-2">
                    <span className="display truncate text-lg sm:text-xl">{g.name}</span>
                    <span aria-hidden="true" className="text-brass transition-transform group-hover:translate-x-0.5">→</span>
                  </span>
                  <span className="text-xs text-muted">{g.note}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">Each game opens against a circuit opponent. Switch to a friend on this device from the opponent menu.</p>
      </section>

      {/* Online */}
      <OnlinePanel />

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Recent activity */}
        <section aria-labelledby="recent-h">
          <h2 id="recent-h" className="display text-xl">Recent matches</h2>
          <div className="mt-3">
            {!ready ? (
              <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5"><Skeleton lines={3} /></div>
            ) : !user ? (
              <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5 text-sm text-muted">
                Your online matches show up here, each with a replay. <button type="button" onClick={ask} className="text-brass underline underline-offset-4">Pick a name</button> to start.
              </div>
            ) : meErr ? (
              <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5 text-sm text-muted">Could not reach the game server.</div>
            ) : (
              <Matches rows={me?.matches.slice(0, 6)} me={user.id} empty="No online matches yet. Try a quick match above." />
            )}
          </div>
        </section>

        {/* Tournaments */}
        <section aria-labelledby="compete-h">
          <h2 id="compete-h" className="display text-xl">Compete</h2>
          <div className="mt-3"><LiveCompetition /></div>
        </section>
      </div>

      <LeagueTeaser />
      <Circuits />
    </div>
  );
}

/** Quick match and private rooms, using the same server calls as the Online page. */
function OnlinePanel() {
  const { user, token, ask } = useAccount();
  const router = useRouter();
  const [game, setGame] = useState<GameId>('chess');
  const [players, setPlayers] = useState(4);
  const [ruleset, setRuleset] = useRuleset(game);
  const [options, setOptions] = useState<Record<string, RuleValues>>({}); // by ruleset
  const custom = (rulesetOf(game, { ruleset })?.options.length ?? 0) > 0;
  const title = gameTitle(game, { ruleset });
  const [busy, setBusy] = useState<'' | 'queue' | 'create'>('');

  // /home?game=pool#online (from a finished game or room) preselects that game.
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get('game');
    if (g && GAMES.some((x) => x.id === g)) setGame(g as GameId);
    // Next resets scroll after mounting, so wait a frame before jumping to the panel.
    if (window.location.hash !== '#online') return;
    const t = setTimeout(() => document.getElementById('online')?.scrollIntoView({ behavior: 'instant' }), 150);
    return () => clearTimeout(t);
  }, []);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token || busy !== 'queue') return;
    const s = getSocket(token);
    const found = (m: { code: string }) => router.push(`/room/${m.code}`);
    s.on('match:found', found);
    return () => {
      s.off('match:found', found);
    };
  }, [token, busy, router]);

  // Leaving the lobby while still searching takes you out of the queue.
  const searching = useRef(false);
  searching.current = busy === 'queue';
  useEffect(() => () => {
    if (token && searching.current) getSocket(token).emit('queue:leave');
  }, [token]);

  const need = () => {
    if (user && token) return true;
    ask();
    return false;
  };

  async function quick() {
    if (!need()) return;
    setErr('');
    setBusy('queue');
    try {
      const r = await emitAck<{ matched: boolean; code: string | null }>(getSocket(token!), 'queue:join', { game, ruleset });
      if (r.matched && r.code) router.push(`/room/${r.code}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy('');
    }
  }
  function cancel() {
    if (token) getSocket(token).emit('queue:leave');
    setBusy('');
  }
  async function create() {
    if (!need()) return;
    setErr('');
    setBusy('create');
    try {
      const r = await emitAck<{ code: string }>(getSocket(token!), 'room:create', { game, config: { players: game === 'ludo' ? players : 2, ruleset, ...(custom ? { rules: options[ruleset!] } : {}) } });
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
    <section id="online" aria-labelledby="online-h" className="mt-8 scroll-mt-20 rounded-[var(--radius-card)] border border-line bg-surface p-5 sm:p-6">
      <h2 id="online-h" className="display text-xl">Play people online</h2>
      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Game for online play">
        {GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            role="radio"
            aria-checked={game === g.id}
            disabled={busy === 'queue'}
            onClick={() => setGame(g.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50 ${game === g.id ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}
          >
            {g.name}
          </button>
        ))}
      </div>
      {openRulesets(game).length > 0 && <div className="mt-5"><RulesetPicker game={game} value={ruleset} onChange={setRuleset} disabled={busy === 'queue'} /></div>}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-raised p-4">
          <p className="font-semibold">Quick match</p>
          <p className="mt-1 text-sm text-bone-2">Rated. Paired with the next player who wants the same game{openRulesets(game).length ? ' and rules' : ''}{game === 'ludo' ? ', two players' : ''}.</p>
          {busy === 'queue' ? (
            <div className="mt-4 flex flex-wrap items-center gap-3" aria-live="polite">
              <span className="inline-flex items-center gap-2 text-sm text-bone"><span className="h-2 w-2 animate-pulse rounded-full bg-brass" aria-hidden="true" />Looking for a {title} opponent…</span>
              <button type="button" onClick={cancel} className="rounded-full border border-line-strong px-4 py-1.5 text-sm">Cancel</button>
            </div>
          ) : (
            <button type="button" onClick={quick} disabled={busy !== ''} className="mt-4 rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink hover:bg-brass-bright disabled:opacity-50">
              Quick match · {title}
            </button>
          )}
        </div>
        <div className="rounded-xl border border-line bg-raised p-4">
          <p className="font-semibold">Play with friends</p>
          <p className="mt-1 text-sm text-bone-2">Unrated. Open a private room and send the code, or join one.</p>
          {game === 'ludo' && (
            <label className="mt-3 flex items-center gap-2 text-sm text-bone-2">
              Players
              <select value={players} onChange={(e) => setPlayers(Number(e.target.value))} className="rounded-md border border-line bg-ink px-2 py-1 text-bone">
                {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
          {custom && (
            <details className="mt-4 rounded-lg border border-line px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold">Optional rules</summary>
              <div className="mt-3"><RuleOptions game={game} ruleset={ruleset} value={options[ruleset!]} onChange={(v) => setOptions((o) => ({ ...o, [ruleset!]: v }))} /></div>
            </details>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={create} disabled={busy !== ''} className="rounded-full border border-line-strong px-4 py-2 text-sm font-semibold hover:border-bone-2 disabled:opacity-50">
              {busy === 'create' ? 'Opening…' : 'Create room'}
            </button>
            <form onSubmit={join} className="flex min-w-0 flex-1 gap-2">
              <label htmlFor="lobby-code" className="sr-only">Room code</label>
              <input
                id="lobby-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Room code"
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                className="w-0 min-w-0 flex-1 rounded-full border border-line bg-ink px-4 py-2 font-mono text-sm uppercase text-bone placeholder:normal-case placeholder:text-muted focus:border-brass"
              />
              <button className="rounded-full border border-line-strong px-4 py-2 text-sm font-semibold hover:border-bone-2">Join</button>
            </form>
          </div>
        </div>
      </div>
      {!user && <p className="mt-3 text-xs text-muted">Online play needs a name; you will be asked for one first.</p>}
      {err && <p role="alert" className="mt-3 text-sm text-ember">{err}</p>}
    </section>
  );
}

/** Circuit opponents: one taped-out Kavren circuit per game, plus the newest community circuits. */
function Circuits() {
  const [community, setCommunity] = useState<CommunityRow[] | null>(null);
  useEffect(() => {
    api<CommunityRow[]>('/api/circuits').then(setCommunity).catch(() => setCommunity([]));
  }, []);

  const featured = useMemo(
    () =>
      // A different style for each game, so the row shows the range rather than four Aggressors.
      (['pool-balanced', 'chess-aggressor', 'checkers-guardian', 'ludo-balanced'] as const)
        .map((k) => PERSONALITIES.find((p) => p.key === k && p.onchain))
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((p) => {
        const rec = PUBLISHED_CIRCUITS.find((c) => c.id === p.onchain?.id);
        return { key: p.key, name: p.name, game: p.game, about: p.blurb, gates: rec?.gates ?? stats(p).gates, id: Number(p.onchain!.id), by: 'Kavren' };
      }),
    [],
  );
  const newest = (community ?? [])
    .slice()
    .sort((a, b) => b.id - a.id)
    .slice(0, 2)
    .map((c) => ({ key: `community:${c.id}`, name: c.name, game: c.game, about: `Made in Circuit Studio${c.author_name ? ` by ${c.author_name}` : ''}.`, gates: c.gates, id: c.id, by: 'Community' }));
  const list = [...newest, ...featured];

  return (
    <section aria-labelledby="circuits-h" className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="circuits-h" className="display text-xl">Circuit opponents</h2>
          <p className="mt-1 text-sm text-bone-2">Opponents built from logic gates and published on X Layer. Each move they make is scored by their own circuit.</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href="/circuits" className="text-brass hover:text-brass-bright">Circuit Gallery →</Link>
          <Link href="/studio" className="text-bone-2 hover:text-bone">Build one in Studio →</Link>
        </div>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((c) => (
          <li key={c.key} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.name}</p>
                <p className="text-xs text-muted">{GAME_NAME[c.game]} · {c.by} · #{c.id}</p>
              </div>
              <span className="shrink-0 rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-bone-2">{c.gates.toLocaleString()} gates</span>
            </div>
            <p className="mt-2 text-sm text-bone-2">{c.about}</p>
            <Link href={`/play/${c.game}?opponent=${c.key}`} className="mt-auto pt-3 text-sm font-semibold text-brass hover:text-brass-bright">Play {c.name} →</Link>
          </li>
        ))}
        {community === null && (
          <li className="rounded-[var(--radius-card)] border border-line bg-surface p-4"><Skeleton lines={3} /></li>
        )}
      </ul>
    </section>
  );
}

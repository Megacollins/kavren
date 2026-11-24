'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { chess, chessBoard, checkers, ludo, pool, die, checkersMoves, encodeCheckersMove, poolShoot, type GameEngine } from '@kavren/engine';
import { api } from '@/lib/api';
import { ChessBoardInteractive, CheckersBoardInteractive } from '@/components/play/boards';
import { Board as LudoBoard, Die, NAME as LUDO_NAME } from '@/components/play/ludo-game';
import { GAME_NAME } from '@/components/profile-parts';
import { EmptyState, ErrorState, LinkButton, Loading } from '@/components/ui';
import type { Playback } from '@/components/play/pool/scene';

const PoolScene = dynamic(() => import('@/components/play/pool/scene').then((m) => m.PoolScene), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-muted">Setting up the table…</div>,
});

const ENGINES: Record<string, GameEngine<any, any, any>> = { chess, checkers, ludo, pool };
const SIDES: Record<string, string[]> = { chess: ['White', 'Black'], checkers: ['Red', 'White'], pool: ['Player 1', 'Player 2'] };

interface Match {
  id: string; game: string; config: any; rated: boolean; seed: string; seed_hash: string;
  players: { userId: string; name: string; seat: number }[]; actions: string[]; winners: number[]; reason: string; started_at: string; ended_at: string;
}

export default function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [m, setM] = useState<Match | null>(null);
  const [err, setErr] = useState<'' | 'missing' | 'down'>('');
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playback, setPlayback] = useState<Playback | null>(null);

  const load = useCallback(() => {
    setErr('');
    api<Match>(`/api/matches/${encodeURIComponent(id)}`)
      .then((x) => { setM(x); setAt(0); })
      .catch((e) => setErr(e.status === 404 ? 'missing' : 'down'));
  }, [id]);
  useEffect(load, [load]);

  // Rebuild every position from the seed and the recorded actions, exactly as the server did.
  const states = useMemo(() => {
    if (!m) return null;
    const engine = ENGINES[m.game];
    const out = [engine.init(m.config, m.seed)];
    try {
      for (const a of m.actions) out.push(engine.apply(out[out.length - 1], engine.decode(a)));
      return { list: out, broken: false };
    } catch {
      return { list: out, broken: true };
    }
  }, [m]);

  const total = states ? states.list.length - 1 : 0;
  const go = useCallback(
    (n: number, animate = false) => {
      if (!m || !states) return;
      const next = Math.max(0, Math.min(total, n));
      if (m.game === 'pool' && animate && next === at + 1) {
        const r = poolShoot(states.list[at], m.actions[at]);
        setPlayback({ frames: r.sim.frames, order: states.list[at].balls.map((b: any) => b.n), start: performance.now(), onDone: () => { setPlayback(null); setAt(next); } });
        return;
      }
      setPlayback(null);
      setAt(next);
    },
    [m, states, total, at],
  );

  // Autoplay: one step at a time; pool waits for each shot's animation to finish.
  useEffect(() => {
    if (!playing || playback) return;
    if (at >= total) return setPlaying(false);
    const t = setTimeout(() => go(at + 1, true), m?.game === 'ludo' ? 450 : 900);
    return () => clearTimeout(t);
  }, [playing, playback, at, total, go, m]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
      else if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, at]);

  if (err === 'missing')
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="sr-only">No such match</h1>
        <div className="rounded-[var(--radius-card)] border border-line bg-surface">
          <EmptyState title="No such match" action={<LinkButton href="/profile" variant="primary">Your match history</LinkButton>}>
            Only finished online matches are saved. This one does not exist, or it has not finished yet.
          </EmptyState>
        </div>
      </section>
    );
  if (err === 'down') return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><ErrorState onRetry={load}>Could not reach the game server.</ErrorState></section>;
  if (!m || !states) return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><Loading label="Loading the match" lines={5} /></section>;

  const s = states.list[at];
  const seatName = (seat: number) => {
    const pl = m!.players.find((x) => x.seat === seat);
    const side = m.game === 'ludo' ? LUDO_NAME[s.colours?.[seat] as keyof typeof LUDO_NAME] : SIDES[m.game]?.[seat];
    return pl ? `${pl.name}${side ? ` (${side})` : ''}` : side ?? `Seat ${seat + 1}`;
  };
  const toAct = ENGINES[m.game].toAct(s);
  const last = at > 0 ? m.actions[at - 1] : null;
  // The last action in words, not wire format.
  const said = (() => {
    if (!last) return 'start';
    if (m.game === 'chess') return chessBoard(s).history().slice(-1)[0] ?? last;
    if (m.game === 'ludo') {
      const who = seatName(states.list[at - 1].turn);
      if (last === 'r') return `${who} rolled ${die(m.seed, states.list[at - 1].rolls)}`;
      if (last === 'p') return `${who} had no move`;
      return `${who} moved token ${Number(last.slice(1)) + 1}`;
    }
    if (m.game === 'pool') {
      const l = s.last;
      if (!l) return 'shot';
      const pots = (l.pocketed as number[]).filter((n) => n !== 0);
      return l.foul ? `foul: ${l.foul}` : pots.length ? `potted ${pots.join(', ')}` : 'no pot';
    }
    return last;
  })();

  let board: React.ReactNode;
  if (m.game === 'chess') board = <ChessBoardInteractive state={s} canMove={false} onMove={() => {}} />;
  else if (m.game === 'checkers') {
    const mv = at > 0 ? checkersMoves(states.list[at - 1]).find((x) => encodeCheckersMove(x) === last) : undefined;
    board = <CheckersBoardInteractive state={s} canMove={false} onMove={() => {}} lastPath={mv?.path ?? []} />;
  } else if (m.game === 'ludo')
    board = (
      <div>
        <LudoBoard s={s} movable={[]} onToken={() => {}} />
        <div className="mt-3 flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-sm">
          <span>{toAct !== null ? <>{seatName(toAct)} to play</> : 'Finished'}</span>
          <Die value={s.roll} spin={s.roll !== null ? s.rolls : 0} small />
        </div>
      </div>
    );
  else
    board = (
      <div className="aspect-[16/10] w-full overflow-hidden rounded-[12px] bg-ink ring-1 ring-line">
        <PoolScene balls={s.balls} playback={playback} aim={null} power={0.5} guide={null} placing={false} view="top" onPointer={() => {}} />
      </div>
    );

  const winnerText = m.winners.length === 0 ? 'No winner' : m.winners.map(seatName).join(', ') + ' won';
  const btn = 'rounded-full border border-line-strong px-3 py-1.5 font-mono text-sm hover:border-bone-2 disabled:opacity-40';

  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
      <Link href="/profile" className="text-sm text-muted hover:text-bone">← Match history</Link>
      <p className="eyebrow mt-6">Replay · {m.rated ? 'rated match' : 'private room'} · {new Date(m.ended_at).toLocaleString()}</p>
      <h1 className="display mt-2 text-[2.2rem] sm:text-[2.8rem]">{GAME_NAME[m.game]}</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className={m.game === 'pool' ? 'min-w-0' : 'mx-auto w-full min-w-0 max-w-[min(100%,calc(100dvh-9rem))]'}>{board}</div>
        <aside className="space-y-4">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <p className="font-semibold">{winnerText}</p>
            <p className="mt-1 text-sm text-bone-2">{m.reason}</p>
            <ul className="mt-3 space-y-1 text-sm" aria-label="Players">
              {[...m.players].sort((a, b) => a.seat - b.seat).map((pl) => (
                <li key={pl.userId} className="flex items-center justify-between gap-2">
                  <Link href={`/players/${pl.userId}`} className="truncate underline decoration-line-strong underline-offset-4 hover:text-brass">{seatName(pl.seat)}</Link>
                  {m.winners.includes(pl.seat) && <span className="text-xs text-win">winner</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button type="button" className={btn} onClick={() => go(0)} disabled={at === 0} aria-label="Start">⏮</button>
                <button type="button" className={btn} onClick={() => go(at - 1)} disabled={at === 0} aria-label="Back one step">◀</button>
                <button type="button" className={btn} onClick={() => go(at + 1, true)} disabled={at >= total} aria-label="Forward one step">▶</button>
                <button type="button" className={btn} onClick={() => go(total)} disabled={at >= total} aria-label="End">⏭</button>
              </div>
              <button type="button" onClick={() => { if (at >= total) go(0); setPlaying((p) => !p); }} className="rounded-full bg-brass px-4 py-1.5 text-sm font-semibold text-ink">
                {playing ? 'Pause' : 'Play'}
              </button>
            </div>
            <input type="range" min={0} max={total} value={at} onChange={(e) => go(Number(e.target.value))} aria-label="Position in the match" className="mt-4 w-full accent-[var(--color-brass)]" />
            <p className="mt-1 flex justify-between font-mono text-[11px] text-muted" aria-live="polite">
              <span>step {at} of {total}</span>
              <span className="truncate">{said}</span>
            </p>
            <p className="mt-3 text-xs text-muted">Arrow keys step, Space plays and pauses.</p>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4 font-mono text-[10px] leading-relaxed text-muted">
            <p className="break-all">Seed {m.seed}</p>
            <p className="mt-1 break-all">Commitment {m.seed_hash}</p>
            <p className="mt-2 font-sans text-xs">
              {states.broken
                ? 'This record could not be replayed to the end with the current game rules.'
                : 'Every position above is rebuilt in your browser from this seed and the recorded moves.'}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}

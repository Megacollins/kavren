'use client';

import dynamic from 'next/dynamic';
import { useCommunity, requestedOpponent } from '../community';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pool, poolShoot, poolTargets, canPlace, encodePool, decodePool, groupOf, HEAD_STRING_X, TABLE, BALL_R, type PoolState, type SimResult } from '@kavren/engine';
import { PERSONALITIES, poolCandidates, withAimError, decide, type Decision } from '@kavren/circuits';
import { DecisionCard } from '../decision-card';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, type Opponent } from '../shell';
import { newSeed, xLayerClient } from '@/lib/chain';
import { BALL } from '@/components/game-art';
import type { Guide, Playback } from './scene';
import { useReportPlay } from '@/lib/league';

const PoolScene = dynamic(() => import('./scene').then((m) => m.PoolScene), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-muted">Setting up the table…</div>,
});

const roster = PERSONALITIES.filter((p) => p.game === 'pool');
const R = BALL_R;

/** First thing the cue ball would touch along `aim`: a ball (ghost position) or a cushion. */
export function traceGuide(s: PoolState, aim: [number, number]): Guide | null {
  const cue = s.balls.find((b) => b.n === 0);
  if (!cue || !cue.on) return null;
  let best = Infinity;
  let hit: Guide['hit'] = null;
  for (const b of s.balls) {
    if (!b.on || b.n === 0) continue;
    const fx = b.x - cue.x, fy = b.y - cue.y;
    const proj = fx * aim[0] + fy * aim[1];
    if (proj <= 0) continue;
    const perp2 = fx * fx + fy * fy - proj * proj;
    if (perp2 > 4 * R * R) continue;
    const t = proj - Math.sqrt(4 * R * R - perp2);
    if (t < best) {
      best = t;
      const gx = cue.x + aim[0] * t, gy = cue.y + aim[1] * t;
      const dx = b.x - gx, dy = b.y - gy, d = Math.hypot(dx, dy) || 1;
      hit = { n: b.n, dir: [dx / d, dy / d] };
    }
  }
  // Cushion distance.
  const tx = aim[0] > 0 ? (TABLE.L - R - cue.x) / aim[0] : aim[0] < 0 ? (R - cue.x) / aim[0] : Infinity;
  const ty = aim[1] > 0 ? (TABLE.W - R - cue.y) / aim[1] : aim[1] < 0 ? (R - cue.y) / aim[1] : Infinity;
  const wall = Math.min(tx, ty);
  if (wall < best) {
    best = wall;
    hit = null;
  }
  return { from: [cue.x, cue.y], to: [cue.x + aim[0] * best, cue.y + aim[1] * best], hit };
}

const PLAYER_VIEW_POCKETS: Record<string, string> = {
  'top-left': 'near-left corner',
  'top-side': 'left side',
  'top-right': 'far-left corner',
  'bottom-left': 'near-right corner',
  'bottom-side': 'right side',
  'bottom-right': 'far-right corner',
};
const TOP_VIEW_POCKETS: Record<string, string> = {
  'top-left': 'top-left corner',
  'top-side': 'top side',
  'top-right': 'top-right corner',
  'bottom-left': 'bottom-left corner',
  'bottom-side': 'bottom side',
  'bottom-right': 'bottom-right corner',
};
/** Pocket names in the circuit's labels follow the top view; rename them for whichever camera is showing. */
export function pocketLabel(label: string, view: 'player' | 'top') {
  const map = view === 'player' ? PLAYER_VIEW_POCKETS : TOP_VIEW_POCKETS;
  return label.replace(/(top|bottom)-(left|side|right)/, (m) => map[m] ?? m);
}

export function SpinPicker({ side, vert, onChange }: { side: number; vert: number; onChange: (s: number, v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const set = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    let y = -((e.clientY - r.top) / r.height - 0.5) * 2;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    onChange(Math.round(x * 50) / 100, Math.round(y * 50) / 100);
  };
  return (
    <div className="flex items-center gap-3">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label="Cue tip position (spin)"
        aria-valuetext={`${vert > 0 ? 'follow' : vert < 0 ? 'draw' : 'centre'}${side ? `, ${side > 0 ? 'right' : 'left'} english` : ''}`}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); set(e); }}
        onPointerMove={(e) => e.buttons && set(e)}
        onKeyDown={(e) => {
          const st = 0.05;
          if (e.key === 'ArrowUp') onChange(side, Math.min(0.5, vert + st));
          else if (e.key === 'ArrowDown') onChange(side, Math.max(-0.5, vert - st));
          else if (e.key === 'ArrowLeft') onChange(Math.max(-0.5, side - st), vert);
          else if (e.key === 'ArrowRight') onChange(Math.min(0.5, side + st), vert);
          else if (e.key === 'Home') onChange(0, 0);
          else return;
          e.preventDefault();
        }}
        className="relative h-16 w-16 shrink-0 cursor-crosshair rounded-full bg-[#f4f0e6] shadow-inner outline-none focus-visible:ring-2 focus-visible:ring-brass"
      >
        <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-black/10" />
        <span className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-black/10" />
        <span
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember ring-2 ring-white"
          style={{ left: `${50 + side * 100}%`, top: `${50 - vert * 100}%` }}
        />
      </div>
      <div className="text-xs text-bone-2">
        <p className="font-semibold text-bone">Spin</p>
        <p>{vert > 0.04 ? 'Follow' : vert < -0.04 ? 'Draw' : 'Stun'}{Math.abs(side) > 0.04 ? ` · ${side > 0 ? 'right' : 'left'} english` : ''}</p>
        <button type="button" className="mt-1 text-muted underline underline-offset-2 hover:text-bone" onClick={() => onChange(0, 0)}>Reset</button>
      </div>
    </div>
  );
}

export function GroupChip({ g }: { g: 'solids' | 'stripes' | null }) {
  if (!g) return <span className="text-muted">open</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: g === 'solids' ? BALL[3] : `linear-gradient(#f1ece0 30%, ${BALL[2]} 30% 70%, #f1ece0 70%)` }} />
      {g}
    </span>
  );
}

export function PoolGame() {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<PoolState>(() => pool.init({}, ''));
  const [aim, setAim] = useState<[number, number]>([1, 0]);
  const [power, setPower] = useState(0.45);
  const [spin, setSpin] = useState<[number, number]>([0, 0]);
  const [view, setView] = useState<'player' | 'top'>('player');
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [pendingState, setPendingState] = useState<PoolState | null>(null);
  const [placed, setPlaced] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const [message, setMessage] = useState<string>('');
  // The circuit's chosen shot, drawn on the table for a moment before it plays.
  const [preview, setPreview] = useState<{ balls: PoolState['balls']; aim: [number, number]; guide: Guide | null } | null>(null);
  const gen = useRef(0);

  const community = useCommunity('pool');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && [...roster, ...community].some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const toAct = pool.toAct(s);
  const isCircuit = personality !== null && toAct === 1;
  const humanTurn = toAct !== null && !isCircuit && !playback && !thinking;
  const placing = humanTurn && !!s.ballInHand && !placed;
  const guide = useMemo(() => (humanTurn && !placing ? traceGuide(s, aim) : null), [s, aim, humanTurn, placing]);

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    const init = pool.init({}, '');
    // Break position preset behind the head string.
    const balls = init.balls.map((b) => (b.n === 0 ? { ...b, x: HEAD_STRING_X - 0.1 } : b));
    setS({ ...init, balls });
    setAim([1, 0]);
    setPower(0.85);
    setSpin([0, 0]);
    setPlayback(null);
    setPendingState(null);
    setPlaced(true);
    setDecision(null);
    setThinking(false);
    setPreview(null);
    setMessage('Break: aim at the rack and shoot. You can move the cue ball behind the line first.');
  }, []);
  useEffect(reset, [reset]);

  const run = useCallback((text: string) => {
    let res: { next: PoolState; sim: SimResult };
    try {
      res = poolShoot(s, text);
    } catch (e) {
      setMessage((e as Error).message.replace(/^illegal action \S+: /, ''));
      return;
    }
    setPendingState(res.next);
    setPlayback({
      frames: res.sim.frames,
      order: s.balls.map((b) => b.n),
      start: performance.now(),
      onDone: () => {
        setS(res.next);
        if (!s.broken) setPower(0.45);
        setPendingState(null);
        setPlayback(null);
        setPlaced(!res.next.ballInHand);
        const l = res.next.last!;
        const pots = l.pocketed.filter((n) => n !== 0);
        const shooterName = (seat: number) => (personality ? (seat === 0 ? 'You' : personality.name) : seat === 0 ? 'Player 1' : 'Player 2');
        if (res.next.result) setMessage('');
        else if (l.foul) setMessage(`Foul: ${l.foul}. ${shooterName(res.next.turn)} ${personality && res.next.turn === 0 ? 'have' : 'has'} ball in hand.`);
        else if (pots.length) setMessage(`Potted ${pots.join(', ')}.${l.kept ? ' Shoot again.' : ''}`);
        else setMessage('No pot. Turn passes.');
      },
    });
  }, [s, personality]);

  // Circuit opponent's turn.
  useEffect(() => {
    if (!isCircuit || playback || !seed) return;
    const my = gen.current;
    setThinking(true);
    const t = setTimeout(() => {
      decide(personality!, poolCandidates(s), seed, s.shots, xLayerClient(), 12000).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        setThinking(false);
        const text = withAimError(d.action, seed, s.shots);
        const a = decodePool(text);
        const len = Math.hypot(a.shot.dx, a.shot.dy) || 1;
        const dir: [number, number] = [a.shot.dx / len, a.shot.dy / len];
        const balls = a.place ? s.balls.map((b) => (b.n === 0 ? { ...b, x: a.place!.x, y: a.place!.y, on: true } : b)) : s.balls;
        setPreview({ balls, aim: dir, guide: traceGuide({ ...s, balls }, dir) });
        later = setTimeout(() => {
          if (gen.current !== my) return;
          setPreview(null);
          run(text);
        }, 1100);
      });
    }, 700);
    let later: ReturnType<typeof setTimeout> | undefined;
    return () => { clearTimeout(t); if (later) clearTimeout(later); };
  }, [isCircuit, playback, s, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  function onPointer(x: number, y: number, kind: 'move' | 'down') {
    if (!humanTurn) return;
    const cue = s.balls.find((b) => b.n === 0)!;
    if (s.ballInHand && (placing || (kind === 'down' && Math.hypot(x - cue.x, y - cue.y) < R * 1.6))) {
      // Place (or pick up and re-place) the cue ball.
      const kitchen = s.ballInHand === 'kitchen';
      const px = Math.min(kitchen ? HEAD_STRING_X : TABLE.L - R, Math.max(R, x));
      const py = Math.min(TABLE.W - R, Math.max(R, y));
      if (kind === 'down' && placing) {
        if (canPlace(s.balls, px, py)) {
          setS((cur) => ({ ...cur, balls: cur.balls.map((b) => (b.n === 0 ? { ...b, x: px, y: py, on: true } : b)) }));
          setPlaced(true);
          setMessage('Cue ball placed. Aim and shoot.');
        } else setMessage('The cue ball cannot go there.');
      } else if (placing && canPlace(s.balls, px, py)) {
        setS((cur) => ({ ...cur, balls: cur.balls.map((b) => (b.n === 0 ? { ...b, x: px, y: py, on: true } : b)) }));
      } else if (kind === 'down') setPlaced(false);
      return;
    }
    const dx = x - cue.x, dy = y - cue.y;
    const d = Math.hypot(dx, dy);
    if (d > R) setAim([dx / d, dy / d]);
  }

  function nudge(deg: number) {
    const a = (deg * Math.PI) / 180;
    setAim(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  }

  function shootNow() {
    if (!humanTurn || placing) return;
    const cue = s.balls.find((b) => b.n === 0)!;
    run(encodePool({ place: s.ballInHand ? { x: cue.x, y: cue.y } : null, shot: { dx: aim[0], dy: aim[1], power, side: spin[0], vert: spin[1] } }));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea, [role=slider]')) return;
      if (e.key === ' ') { e.preventDefault(); shootNow(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(e.shiftKey ? -2 : -0.25); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(e.shiftKey ? 2 : 0.25); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const shown = preview ? { ...s, balls: preview.balls } : pendingState && !playback ? pendingState : s;
  const outcome = pool.outcome(s);
  useReportPlay(personality, personality && outcome.over ? (!outcome.winners.length ? 'draw' : outcome.winners[0] === 0 ? 'win' : 'loss') : null, seed);
  const name = (seat: number) => (personality ? (seat === 0 ? 'You' : personality.name) : `Player ${seat + 1}`);
  let status: string;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    const w = outcome.winners[0];
    [status, tone] = personality ? (w === 0 ? ['You win', 'win'] : [`${personality.name} wins`, 'loss']) : [`${name(w)} wins`, 'win'];
  } else if (playback) [status, tone] = ['Balls rolling…', 'neutral'];
  else if (thinking) [status, tone] = [`${personality!.name} is lining up`, 'neutral'];
  else if (isCircuit) [status, tone] = [`${personality!.name} to shoot`, 'neutral'];
  else status = personality ? (placing ? 'Ball in hand' : 'Your shot') : `${name(toAct!)}${placing ? ': ball in hand' : ' to shoot'}`;

  const remaining = (g: 'solids' | 'stripes' | null) => (g ? s.balls.filter((b) => b.on && groupOf(b.n) === g).length : null);
  const legal = poolTargets(s);

  const seatChip = (seat: 0 | 1) => {
    const active = !outcome.over && toAct === seat;
    return (
      <span className={`pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1 backdrop-blur transition-colors ${active ? 'bg-ink/90 ring-2 ring-brass' : 'bg-ink/70 text-bone-2'}`}>
        {active && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brass" />}
        <span className={active ? 'font-semibold text-bone' : ''}>{name(seat)}</span> · <GroupChip g={s.groups[seat]} />
        {remaining(s.groups[seat]) !== null && <span className="text-muted">({remaining(s.groups[seat])} left)</span>}
        {active && <span className="sr-only">, to shoot</span>}
      </span>
    );
  };

  const board = (
    // Width is capped by the viewport height so the whole table fits on a landscape phone.
    <div className="mx-auto w-full max-w-[calc((100dvh-5rem)*1.6)]">
      <div className="relative">
        <div className="aspect-[16/10] w-full overflow-hidden rounded-[12px] bg-ink ring-1 ring-line">
          <PoolScene
            balls={shown.balls}
            playback={playback}
            aim={preview ? preview.aim : humanTurn ? aim : null}
            power={preview ? 0.5 : power}
            guide={preview ? preview.guide : guide}
            placing={placing}
            view={view}
            onPointer={onPointer}
          />
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between gap-2 p-2 text-[11px] sm:p-3 sm:text-xs">
          {seatChip(0)}
          {seatChip(1)}
        </div>
        <button
          type="button"
          onClick={() => setView((v) => (v === 'player' ? 'top' : 'player'))}
          className="absolute bottom-2 right-2 rounded-full bg-ink/75 px-3 py-1.5 text-xs text-bone backdrop-blur hover:bg-ink sm:bottom-3 sm:right-3"
        >
          {view === 'player' ? 'Top view' : 'Player view'}
        </button>
        {preview && personality && (
          <p className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-ink/80 px-3 py-1.5 text-xs text-bone backdrop-blur sm:bottom-3 sm:left-3">
            {personality.name}: {decision ? pocketLabel(decision.label, view) : 'lining up'}
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        {placing ? (
          'Tap or click the table to place the cue ball.'
        ) : (
          <>
            <span className="pointer-coarse:hidden">Point at the table to aim. Arrow keys fine-tune (Shift for bigger steps). Space shoots.</span>
            <span className="hidden pointer-coarse:inline">Drag on the table to aim, set power, then Shoot.</span>
          </>
        )}
      </p>
    </div>
  );

  return (
    <GameLayout
      title="8-Ball Pool"
      online="pool"
      wide
      board={board}
      side={
        <>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={tone}>{status}</StatusLine>
            <p className="mt-1 min-h-[2.5em] text-xs text-bone-2" aria-live="polite">{outcome.over ? outcome.reason : message}</p>
            {!outcome.over && <p className="mt-1 text-xs text-muted">Legal first ball: {legal.length > 7 ? 'any except the 8' : legal.join(', ')}</p>}

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="flex justify-between text-xs"><span className="font-semibold">Power</span><span className="font-mono text-muted">{Math.round(power * 100)}</span></span>
                <input type="range" min={5} max={100} value={Math.round(power * 100)} onChange={(e) => setPower(Number(e.target.value) / 100)} className="mt-2 w-full accent-[var(--color-brass)]" aria-label="Shot power" />
              </label>
              <SpinPicker side={spin[0]} vert={spin[1]} onChange={(a, b) => setSpin([a, b])} />
              <div className="flex flex-wrap gap-2">
                <SmallButton onClick={() => nudge(-0.25)} disabled={!humanTurn || placing}>◀ Aim</SmallButton>
                <SmallButton onClick={() => nudge(0.25)} disabled={!humanTurn || placing}>Aim ▶</SmallButton>
                <SmallButton primary onClick={shootNow} disabled={!humanTurn || placing}>Shoot</SmallButton>
              </div>
            </div>
          </div>
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(); }} personalities={all} />
          <SmallButton onClick={reset}>New game</SmallButton>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} relabel={(l) => pocketLabel(l, view)} wideLabels />}
        </>
      }
    />
  );
}

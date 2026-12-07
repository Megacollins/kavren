'use client';

// Live boards for server-run matches. The server's state is the truth; these render it and send
// the player's action. Pool re-simulates each shot locally from the previous state (the physics is
// deterministic) to animate it, and checks the result against the server's state.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ludo, ludoNaija, type NaijaState, movableTokens, poolShoot, poolTargets, canPlace, encodePool, HEAD_STRING_X, TABLE, BALL_R, type PoolState } from '@kavren/engine';
import { ChessBoardInteractive, CheckersBoardInteractive } from '../play/boards';
import { Board as LudoBoard, Die } from '../play/ludo-game';
import { NaijaPlayers, NaijaTable } from '../play/naija-table';
import { movePath } from '@/lib/rulesets';
import { traceGuide, SpinPicker } from '../play/pool/pool-game';
import type { Playback } from '../play/pool/scene';
import type { Snapshot } from './types';

import { PoolScene } from '../play/pool/lazy-scene';

interface Props {
  snap: Snapshot;
  mySeat: number;
  send: (action: string) => void;
}

export function OnlineBoard(p: Props) {
  if (p.snap.game === 'chess') return <ChessOnline {...p} />;
  if (p.snap.game === 'checkers') return <CheckersOnline {...p} />;
  if (p.snap.game === 'ludo') return p.snap.state.ruleset === 'naija' ? <NaijaOnline {...p} /> : <LudoOnline {...p} />;
  return <PoolOnline {...p} />;
}

function TurnNote({ snap, mySeat }: { snap: Snapshot; mySeat: number }) {
  if (snap.status !== 'playing') return null;
  const mine = snap.toAct === mySeat;
  return (
    <p role="status" aria-live="polite" className={`mt-3 text-sm ${mine ? 'text-brass' : 'text-muted'}`}>
      {mySeat < 0 ? 'Spectating.' : mine ? 'Your turn.' : `Waiting for ${snap.seats[snap.toAct ?? 0]?.name ?? 'opponent'}…`}
    </p>
  );
}

function ChessOnline({ snap, mySeat, send }: Props) {
  const canMove = snap.status === 'playing' && snap.toAct === mySeat;
  return (
    <div className="mx-auto max-w-[min(100%,calc(100dvh-10rem))]">
      <ChessBoardInteractive state={snap.state} canMove={canMove} onMove={send} flip={mySeat === 1} />
      <TurnNote snap={snap} mySeat={mySeat} />
    </div>
  );
}

function CheckersOnline({ snap, mySeat, send }: Props) {
  const canMove = snap.status === 'playing' && snap.toAct === mySeat;
  const last = movePath(snap.lastAction);
  return (
    <div className="mx-auto max-w-[min(100%,calc(100dvh-10rem))]">
      <CheckersBoardInteractive state={snap.state} canMove={canMove} onMove={(a) => send(a)} lastPath={last} flip={mySeat === 1} />
      <TurnNote snap={snap} mySeat={mySeat} />
    </div>
  );
}

function NaijaOnline({ snap, mySeat, send }: Props) {
  const s = snap.state as NaijaState;
  const mine = snap.status === 'playing' && snap.toAct === mySeat;
  const pass = mine && !!s.dice && ludoNaija.legalActions(s)[0] === 'p';
  const names = snap.seats.map((x, i) => (i === mySeat ? 'You' : x?.name ?? snap.seatLabels[i]));
  // The last roll stays on the table after it is played.
  const [face, setFace] = useState<readonly number[] | null>(s.dice);
  useEffect(() => { if (s.dice) setFace(s.dice); }, [s.dice]);
  useEffect(() => {
    if (!pass) return;
    const t = setTimeout(() => send('p'), 1300);
    return () => clearTimeout(t);
  }, [pass, send]);
  return (
    <div className="mx-auto max-w-[min(100%,calc(100dvh-10rem))]">
      <NaijaTable s={s} names={names} canAct={mine} onAction={send} dice={s.dice ?? face} />
      <div className="mt-3"><NaijaPlayers s={s} names={names} over={snap.status !== 'playing'} /></div>
      <TurnNote snap={snap} mySeat={mySeat} />
      <p className="mt-2 text-xs text-muted">Dice are rolled by the server from a seed committed at the start and revealed at the end. A die left for 45 s is played automatically.</p>
    </div>
  );
}

function LudoOnline({ snap, mySeat, send }: Props) {
  const s = snap.state;
  const mine = snap.status === 'playing' && snap.toAct === mySeat;
  const legal = useMemo(() => (snap.status === 'playing' ? ludo.legalActions(s) : []), [s, snap.status]);
  const movable = mine && s.roll !== null ? movableTokens(s) : [];
  useEffect(() => {
    if (!mine || legal[0]?.t !== 'pass') return;
    const t = setTimeout(() => send('p'), 900);
    return () => clearTimeout(t);
  }, [mine, legal, send]);
  return (
    <div className="mx-auto max-w-[min(100%,calc(100dvh-10rem))]">
      <LudoBoard s={s} movable={movable} onToken={(t) => send(`m${t}`)} />
      <div className="mt-3 flex items-center gap-4">
        <Die value={s.roll} spin={s.roll !== null ? s.rolls : 0} />
        <button
          type="button"
          disabled={!mine || s.roll !== null}
          onClick={() => send('r')}
          className="rounded-full bg-brass px-5 py-2 text-sm font-semibold text-ink disabled:opacity-40"
        >
          Roll
        </button>
        <TurnNote snap={snap} mySeat={mySeat} />
      </div>
      <p className="mt-2 text-xs text-muted">Dice are rolled by the server from a seed committed at the start and revealed at the end. A turn left for 30 s is played automatically.</p>
    </div>
  );
}

function PoolOnline({ snap, mySeat, send }: Props) {
  const server = snap.state as PoolState;
  const [shown, setShown] = useState<PoolState>(server);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [aim, setAim] = useState<[number, number]>([1, 0]);
  const [power, setPower] = useState(0.85);
  const [spin, setSpin] = useState<[number, number]>([0, 0]);
  const [view, setView] = useState<'player' | 'top'>('player');
  const [cue, setCue] = useState<{ x: number; y: number } | null>(null);
  const [placing, setPlacing] = useState(false);
  const prev = useRef<{ seq: number; state: PoolState } | null>(null);
  const [mismatch, setMismatch] = useState(false);

  // Animate each new shot from the previous state.
  useEffect(() => {
    const before = prev.current;
    prev.current = { seq: snap.seq, state: server };
    if (before && snap.seq === before.seq + 1 && snap.lastAction) {
      try {
        const res = poolShoot(before.state, snap.lastAction);
        const same = JSON.stringify(res.next.balls) === JSON.stringify(server.balls);
        if (!same) setMismatch(true);
        const startBalls = res.next && before.state.ballInHand
          ? (() => {
              const m = /^s:(-?\d+),(-?\d+);/.exec(snap.lastAction!);
              return m ? before.state.balls.map((b) => (b.n === 0 ? { ...b, x: Number(m[1]) / 10000, y: Number(m[2]) / 10000, on: true } : b)) : before.state.balls;
            })()
          : before.state.balls;
        setShown({ ...before.state, balls: startBalls });
        setPlayback({ frames: res.sim.frames, order: startBalls.map((b) => b.n), start: performance.now(), onDone: () => { setPlayback(null); setShown(server); } });
        return;
      } catch {
        /* fall through: just show the server state */
      }
    }
    setShown(server);
    setPlayback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.seq]);

  const myTurn = snap.status === 'playing' && snap.toAct === mySeat && !playback;
  useEffect(() => {
    setCue(null);
    setPlacing(false);
    if (myTurn && server.broken) setPower((p) => (p > 0.8 ? 0.45 : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.seq, myTurn]);

  const balls = useMemo(() => (cue ? shown.balls.map((b) => (b.n === 0 ? { ...b, x: cue.x, y: cue.y, on: true } : b)) : shown.balls), [shown, cue]);
  const view_s = { ...shown, balls };
  const guide = myTurn && !placing ? traceGuide(view_s, aim) : null;

  function onPointer(x: number, y: number, kind: 'move' | 'down') {
    if (!myTurn) return;
    const c = balls.find((b) => b.n === 0)!;
    if (server.ballInHand && (placing || (kind === 'down' && Math.hypot(x - c.x, y - c.y) < BALL_R * 1.6))) {
      const kitchen = server.ballInHand === 'kitchen';
      const px = Math.min(kitchen ? HEAD_STRING_X : TABLE.L - BALL_R, Math.max(BALL_R, x));
      const py = Math.min(TABLE.W - BALL_R, Math.max(BALL_R, y));
      if (!placing && kind === 'down') return setPlacing(true);
      if (canPlace(server.balls, px, py)) {
        setCue({ x: px, y: py });
        if (kind === 'down') setPlacing(false);
      }
      return;
    }
    const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy);
    if (d > BALL_R) setAim([dx / d, dy / d]);
  }

  function shoot() {
    if (!myTurn || placing) return;
    const c = balls.find((b) => b.n === 0)!;
    send(encodePool({ place: server.ballInHand ? { x: c.x, y: c.y } : null, shot: { dx: aim[0], dy: aim[1], power, side: spin[0], vert: spin[1] } }));
  }

  const legal = poolTargets(server);
  return (
    <div>
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[12px] bg-ink ring-1 ring-line">
        <PoolScene balls={balls} playback={playback} aim={myTurn ? aim : null} power={power} guide={guide} placing={placing} view={view} onPointer={onPointer} />
        <button type="button" onClick={() => setView((v) => (v === 'player' ? 'top' : 'player'))} className="absolute bottom-3 right-3 rounded-full bg-ink/75 px-3 py-1.5 text-xs backdrop-blur">
          {view === 'player' ? 'Top view' : 'Player view'}
        </button>
      </div>
      <TurnNote snap={snap} mySeat={mySeat} />
      {server.last?.foul && !playback && <p className="mt-1 text-sm text-ember">Foul: {server.last.foul}.</p>}
      {mismatch && <p className="mt-1 text-xs text-ember">Local replay differed from the server; showing the server’s table.</p>}
      {myTurn && (
        <div className="mt-4 grid gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
          <label className="block">
            <span className="flex justify-between text-xs"><span className="font-semibold">Power</span><span className="font-mono text-muted">{Math.round(power * 100)}</span></span>
            <input type="range" min={5} max={100} value={Math.round(power * 100)} onChange={(e) => setPower(Number(e.target.value) / 100)} className="mt-2 w-full accent-[var(--color-brass)]" aria-label="Shot power" />
          </label>
          <SpinPicker side={spin[0]} vert={spin[1]} onChange={(a, b) => setSpin([a, b])} />
          <button type="button" onClick={shoot} disabled={placing} className="rounded-full bg-brass px-6 py-2.5 font-semibold text-ink disabled:opacity-40">Shoot</button>
          <p className="text-xs text-muted sm:col-span-3">
            {server.ballInHand ? 'Ball in hand: click the cue ball to pick it up, click again to place it. ' : ''}Legal first ball: {legal.length > 7 ? 'any except the 8' : legal.join(', ')}. 90 s per shot.
          </p>
        </div>
      )}
    </div>
  );
}

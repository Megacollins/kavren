'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommunity, requestedOpponent } from './community';
import { engineFor, type RuleValues, type CheckersState, type DraughtsState } from '@kavren/engine';
import { boardRules, gameTitle, movePath, useRuleset } from '@/lib/rulesets';
import { LocalOptions, RulesetPicker } from '../ruleset-picker';
import { CheckersBoardInteractive } from './boards';
import { PERSONALITIES, checkersCandidates, decide, type Decision } from '@kavren/circuits';
import { DecisionCard } from './decision-card';
import { useReportPlay } from '@/lib/league';
import { GameLayout, OpponentPicker, SmallButton, StatusLine, GameOverPanel, type Opponent } from './shell';
import { newSeed, xLayerClient } from '@/lib/chain';

const roster = PERSONALITIES.filter((p) => p.game === 'checkers');

export function CheckersGame() {
  const [rules, setRules, ready] = useRuleset('checkers');
  if (!ready) return <GameLayout title="Checkers" board={<div className="aspect-square w-full rounded-[10px] bg-surface ring-1 ring-line" />} side={null} />;
  return <Game key={rules} ruleset={rules} picker={<RulesetPicker game="checkers" value={rules} onChange={setRules} stack />} />;
}

function Game({ ruleset, picker }: { ruleset?: string; picker: React.ReactNode }) {
  const checkers = useMemo(() => engineFor('checkers', { ruleset }), [ruleset]);
  const [options, setOptions] = useState<RuleValues>();
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [seed, setSeed] = useState('');
  const [s, setS] = useState<CheckersState | DraughtsState>(() => checkers.init({}, ''));
  const [lastPath, setLastPath] = useState<number[]>([]);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const gen = useRef(0);

  const community = useCommunity('checkers');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && [...roster, ...community].some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const SIDE = boardRules(s).side;
  const outcome = checkers.outcome(s);
  useReportPlay(personality, personality && outcome.over ? (!outcome.winners.length ? 'draw' : outcome.winners[0] === 0 ? 'win' : 'loss') : null, seed);
  const toAct = checkers.toAct(s);
  const humanTurn = toAct !== null && (opp.kind === 'friend' || toAct === 0) && !thinking;
  const moves = useMemo(() => boardRules(s).moves(), [s]);
  const mustCapture = moves.some((m) => m.captures.length > 0);

  const reset = useCallback(() => {
    gen.current++;
    setSeed(newSeed());
    setS(checkers.init({ ruleset, rules: options }, ''));
    setLastPath([]);
    setDecision(null);
    setThinking(false);
  }, [checkers, ruleset, options]);
  useEffect(reset, [reset]);

  useEffect(() => {
    if (!personality || toAct !== 1 || !seed) return;
    const my = gen.current;
    setThinking(true);
    const t = setTimeout(() => {
      decide(personality, checkersCandidates(s), seed, s.history.length, xLayerClient()).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        setLastPath(movePath(d.action));
        setS((cur) => checkers.apply(cur, d.action));
        setThinking(false);
      });
    }, 450);
    return () => clearTimeout(t);
  }, [s, toAct, personality, seed, checkers]);

  let status: string;
  let tone: 'neutral' | 'win' | 'loss' | 'turn' = 'turn';
  if (outcome.over) {
    if (!outcome.winners.length) [status, tone] = [`Draw · ${outcome.reason}`, 'neutral'];
    else if (opp.kind === 'friend') [status, tone] = [`${SIDE[outcome.winners[0]]} wins`, 'win'];
    else [status, tone] = outcome.winners[0] === 0 ? ['You win', 'win'] : [`${personality!.name} wins`, 'loss'];
  } else if (thinking) [status, tone] = [`${personality!.name} is thinking`, 'neutral'];
  else status = opp.kind === 'friend' ? `${SIDE[toAct!]} to move` : 'Your move';

  const result = !outcome.over
    ? null
    : !outcome.winners.length
      ? { title: 'Draw', tone: 'neutral' as const }
      : opp.kind === 'friend'
        ? { title: `${SIDE[outcome.winners[0]]} wins`, tone: 'win' as const }
        : outcome.winners[0] === 0
          ? { title: 'You win', tone: 'win' as const }
          : { title: `${personality!.name} wins`, tone: 'loss' as const };

  const board = (
    <div className="relative">
    <CheckersBoardInteractive
      state={s}
      canMove={humanTurn}
      lastPath={lastPath}
      onMove={(action, path) => {
        setLastPath(path);
        setS((cur) => checkers.apply(cur, action));
      }}
    />
    {result && <GameOverPanel title={result.title} tone={result.tone} reason={outcome.reason ?? ''} onNew={reset} online="checkers" />}
    </div>
  );

  return (
    <GameLayout
      title={gameTitle('checkers', { ruleset })}
      online="checkers"
      board={board}
      side={
        <>
          {picker}
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(); }} personalities={all} />
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={tone}>{status}</StatusLine>
            <p className="mt-1 text-xs text-muted">
              {opp.kind === 'circuit' ? `You play ${SIDE[0]} and move first.` : `${SIDE[0]} moves first. Pass the device after each move.`}
              {mustCapture && !outcome.over && humanTurn ? ' A capture is available, so you must take it.' : ''}
            </p>
            <div className="mt-4"><SmallButton primary onClick={reset}>New game</SmallButton></div>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} />}
          <LocalOptions game="checkers" ruleset={ruleset} value={options} onChange={setOptions} />
        </>
      }
    />
  );
}

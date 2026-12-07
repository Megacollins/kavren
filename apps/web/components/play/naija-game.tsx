'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { HOME, NAIJA_RATED, ludoNaija, type NaijaRules, type NaijaState } from '@kavren/engine';
import { PERSONALITIES, decide, turnOf, type Decision } from '@kavren/circuits';
import { newSeed, xLayerClient } from '@/lib/chain';
import { useReportPlay } from '@/lib/league';
import { HouseRules } from '../ruleset-picker';
import { useCommunity, requestedOpponent } from './community';
import { DecisionCard } from './decision-card';
import { HEX, NAME } from './ludo-game';
import { NaijaTable } from './naija-table';
import { GameLayout, GameOverPanel, OpponentPicker, SmallButton, StatusLine, type Opponent } from './shell';

const roster = PERSONALITIES.filter((p) => p.game === 'ludo');
const fresh = (players: 2 | 4, rules: NaijaRules, seed: string) => ludoNaija.init({ ruleset: 'naija', players, rules }, seed);

export function NaijaGame({ picker }: { picker: React.ReactNode }) {
  const [opp, setOpp] = useState<Opponent>({ kind: 'circuit', key: roster[2].key });
  const [players, setPlayers] = useState<2 | 4>(2);
  const [rules, setRules] = useState<NaijaRules>(NAIJA_RATED);
  const [s, setS] = useState<NaijaState>(() => fresh(2, NAIJA_RATED, 'pending'));
  const [decision, setDecision] = useState<Decision | null>(null);
  const [thinking, setThinking] = useState(false);
  const [face, setFace] = useState<readonly [number, number] | null>(null); // the last roll stays visible after it is played
  const gen = useRef(0);

  const community = useCommunity('ludo');
  const all = [...roster, ...community];
  const personality = opp.kind === 'circuit' ? all.find((p) => p.key === opp.key) ?? roster[0] : null;
  useEffect(() => {
    const want = requestedOpponent();
    if (want && [...roster, ...community].some((p) => p.key === want)) setOpp({ kind: 'circuit', key: want });
  }, [community]);
  const outcome = ludoNaija.outcome(s);
  useReportPlay(personality, personality && outcome.over ? (outcome.winners[0] === 0 ? 'win' : 'loss') : null, s.seed);
  const toAct = ludoNaija.toAct(s);
  const circuitTurn = personality !== null && toAct !== null && toAct !== 0;

  const reset = useCallback((n: 2 | 4, r: NaijaRules) => {
    gen.current++;
    setS(fresh(n, r, newSeed()));
    setDecision(null);
    setThinking(false);
    setFace(null);
  }, []);
  useEffect(() => reset(2, NAIJA_RATED), [reset]);
  useEffect(() => { if (s.dice) setFace(s.dice); }, [s.dice]);

  const act = useCallback((a: string) => setS((cur) => ludoNaija.apply(cur, a)), []);

  // Forced passes for everyone, and whole turns for circuit seats.
  useEffect(() => {
    if (toAct === null || s.seed === 'pending') return;
    const my = gen.current;
    const later = (ms: number, a: string) => {
      const t = setTimeout(() => gen.current === my && act(a), ms);
      return () => clearTimeout(t);
    };
    if (ludoNaija.legalActions(s)[0] === 'p') return later(1300, 'p');
    if (!circuitTurn) return;
    if (!s.dice) return later(700, 'r');
    const t = turnOf(ludoNaija, 'ludo', s);
    if ('forced' in t) return later(1000, t.forced);
    setThinking(true);
    const timer = setTimeout(() => {
      decide(personality!, t.candidates, s.seed, s.rolls, xLayerClient()).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        setThinking(false);
        act(d.action);
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [s, toAct]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = (seat: number) => (personality ? (seat === 0 ? 'You' : personality.name) : NAME[s.colours[seat]]);
  const winner = outcome.over ? outcome.winners[0] : null;
  const won = winner !== null ? (personality && winner === 0 ? 'You win' : `${personality ? `${NAME[s.colours[winner]]} (${personality.name})` : NAME[s.colours[winner]]} wins`) : '';
  const status = won || (toAct !== null ? `${personality && toAct === 0 ? 'Your' : `${NAME[s.colours[toAct]]}'s`} turn${s.again ? ', again' : ''}` : '');
  return (
    <GameLayout
      title="Naija Ludo"
      online="ludo"
      board={
        <NaijaTable s={s} canAct={toAct !== null && !circuitTurn && s.seed !== 'pending'} onAction={act} dice={s.dice ?? face}>
          {winner !== null && <GameOverPanel title={personality ? (winner === 0 ? 'You win' : `${NAME[s.colours[winner]]} wins`) : `${NAME[s.colours[winner]]} wins`} tone={personality && winner !== 0 ? 'loss' : 'win'} reason="all four tokens home" onNew={() => reset(players, rules)} online="ludo" />}
        </NaijaTable>
      }
      side={
        <>
          {picker}
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(players, rules); }} personalities={all} friendLabel="Friends on this device" />
          <div className="flex gap-2" role="group" aria-label="Number of players">
            {([2, 4] as const).map((n) => <SmallButton key={n} primary={players === n} onClick={() => { setPlayers(n); reset(n, rules); }}>{n} players</SmallButton>)}
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={winner !== null ? (personality && winner !== 0 ? 'loss' : 'win') : circuitTurn ? 'neutral' : 'turn'}>{status}</StatusLine>
            <ul className="mt-3 space-y-1 text-xs" aria-label="Players">
              {s.colours.map((c, seat) => (
                <li key={c} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${toAct === seat ? 'bg-raised ring-1 ring-brass' : ''}`}>
                  <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: HEX[c] }} />
                  <span className="flex-1 truncate">{label(seat)}<span className="sr-only">, {NAME[c]}</span></span>
                  <span className="font-mono text-[10px] text-muted">{s.tokens[seat].filter((p) => p === HOME).length}/4 home</span>
                </li>
              ))}
            </ul>
            <div className="mt-4"><SmallButton onClick={() => reset(players, rules)}>New game</SmallButton></div>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} wideLabels />}
          <details className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <summary className="cursor-pointer text-sm font-semibold">House rules</summary>
            <div className="mt-3"><HouseRules value={rules} onChange={(r) => { setRules(r); reset(players, r); }} /></div>
            <p className="mt-3 text-xs text-muted">Changing a rule starts a new game. Rated games online always use the standard set.</p>
          </details>
        </>
      }
    />
  );
}

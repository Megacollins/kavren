'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NAIJA_RATED, ludoNaija, naijaRules, naijaSide, planActions, type NaijaRules, type NaijaState } from '@kavren/engine';
import { PERSONALITIES, decide, turnOf, type Decision } from '@kavren/circuits';
import { newSeed, xLayerClient } from '@/lib/chain';
import { useReportPlay } from '@/lib/league';
import { LocalOptions } from '../ruleset-picker';
import { useCommunity, requestedOpponent } from './community';
import { DecisionCard } from './decision-card';
import { NaijaPlayers, NaijaTable } from './naija-table';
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
  const [face, setFace] = useState<readonly number[] | null>(null); // the last roll stays visible after it is played
  const gen = useRef(0);
  const plan = useRef<string[]>([]); // the rest of the turn a circuit has chosen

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
    plan.current = [];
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
    if (!s.dice) {
      plan.current = [];
      return later(700, 'r');
    }
    // The circuit chose a whole turn; its dice go through the same checks as a person's, one at a time.
    if (s.used.includes(true) && plan.current.length && ludoNaija.legalActions(s).includes(plan.current[0])) return later(900, plan.current[0]);
    const t = turnOf(ludoNaija, 'ludo', s);
    const begin = (choice: string) => {
      const [first, ...rest] = planActions(choice);
      plan.current = rest;
      return first;
    };
    if ('forced' in t) return later(1000, begin(t.forced));
    setThinking(true);
    const timer = setTimeout(() => {
      decide(personality!, t.candidates, s.seed, s.rolls, xLayerClient()).then((d) => {
        if (gen.current !== my) return;
        setDecision(d);
        setThinking(false);
        act(begin(d.action));
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [s, toAct]); // eslint-disable-line react-hooks/exhaustive-deps

  const names = s.kills.map((_, seat) => (personality ? (seat === 0 ? 'You' : personality.name) : naijaSide(players, seat)));
  const winner = outcome.over ? outcome.winners[0] : null;
  const won = winner !== null ? (personality && winner === 0 ? 'You win' : `${personality && players > 2 ? `${names[winner]} (${naijaSide(players, winner)})` : names[winner]} wins`) : '';
  const status = won || (toAct !== null ? (personality && toAct === 0 ? `Your turn${s.again ? ', again' : ''}` : `${names[toAct]} to play`) : '');
  return (
    <GameLayout
      title="Naija Ludo"
      online="ludo"
      board={
        <NaijaTable s={s} names={names} canAct={toAct !== null && !circuitTurn && s.seed !== 'pending'} onAction={act} dice={s.dice ?? face}>
          {winner !== null && <GameOverPanel title={won} tone={personality && winner !== 0 ? 'loss' : 'win'} reason={`all ${players === 2 ? 8 : 4} tokens finished`} onNew={() => reset(players, rules)} online="ludo" />}
        </NaijaTable>
      }
      side={
        <>
          {picker}
          <OpponentPicker value={opp} onChange={(o) => { setOpp(o); reset(players, rules); }} personalities={all} friendLabel="Friends on this device" />
          <div className="flex gap-2" role="group" aria-label="Number of players">
            {([2, 4] as const).map((n) => <SmallButton key={n} primary={players === n} onClick={() => { setPlayers(n); reset(n, rules); }}>{n} players</SmallButton>)}
          </div>
          <p className="-mt-2 text-xs text-muted">{players === 2 ? 'Two houses each: you hold Red and Yellow.' : 'One house each: you hold Red.'}</p>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <StatusLine tone={winner !== null ? (personality && winner !== 0 ? 'loss' : 'win') : circuitTurn ? 'neutral' : 'turn'}>{status}</StatusLine>
            <div className="mt-3"><NaijaPlayers s={s} names={names} over={winner !== null} /></div>
            <div className="mt-4"><SmallButton onClick={() => reset(players, rules)}>New game</SmallButton></div>
          </div>
          {personality && <DecisionCard p={personality} d={decision} thinking={thinking} wideLabels />}
          <LocalOptions game="ludo" ruleset="naija" value={{ ...rules }} onChange={(v) => { const r = naijaRules(v); setRules(r); reset(players, r); }} />
        </>
      }
    />
  );
}

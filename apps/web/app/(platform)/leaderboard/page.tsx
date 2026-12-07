'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ratingKey } from '@kavren/engine';
import { GAME_LABEL, type CircuitStat } from '@/lib/league';
import { openRulesets, rulesetLabel } from '@/lib/rulesets';
import { Avatar } from '@/components/account';
import { Loading, EmptyState, ErrorState, LinkButton } from '@/components/ui';

const GAMES = ['pool', 'chess', 'checkers', 'ludo'];
type Row = { id: string; name: string; avatar: string; rating: number; games: number; wins: number; losses: number; draws: number };

export default function Leaderboard() {
  const [tab, setTab] = useState<'players' | 'circuits'>('players');
  const [game, setGame] = useState('pool');
  const [rules, setRules] = useState('');
  const key = ratingKey(game, { ruleset: rules });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [circuits, setCircuits] = useState<CircuitStat[] | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (GAMES.includes(q.get('game') ?? '')) setGame(q.get('game')!);
    if (q.get('rules')) setRules(q.get('rules')!);
    if (q.get('tab') === 'circuits') setTab('circuits');
  }, []);
  useEffect(() => {
    let live = true;
    setErr('');
    const fail = () => live && setErr('Could not reach the game server.');
    if (tab === 'players') {
      setRows(null);
      api<Row[]>(`/api/leaderboard/${key}`).then((r) => live && setRows(r)).catch(fail);
    } else api<CircuitStat[]>('/api/circuits/stats').then((r) => live && setCircuits(r)).catch(fail);
    return () => { live = false; };
  }, [tab, game, key, attempt]);

  const rate = (c: CircuitStat) => (c.league.played ? c.league.wins / c.league.played : -1);
  const ranked = circuits?.filter((c) => c.game === game).sort((a, b) => b.league.titles - a.league.titles || b.league.wins - a.league.wins || rate(b) - rate(a) || b.plays - a.plays || a.id - b.id);
  const chip = (on: boolean) => `rounded-full px-4 py-2 text-sm font-semibold ${on ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`;

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Rankings</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">Leaderboard</h1>
      <div className="mt-6 flex gap-6 border-b border-line" role="tablist" aria-label="Ranking">
        {(['players', 'circuits'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-3 text-sm font-semibold ${tab === t ? 'border-brass text-bone' : 'border-transparent text-muted hover:text-bone'}`}>
            {t === 'players' ? 'Players' : 'Circuits'}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-bone-2">{tab === 'players' ? 'Elo from rated quick matches. Everyone starts at 1200.' : 'Circuit League record: titles, then wins, then win rate. Plays are finished games against people.'}</p>
      <div className="mt-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Game">
        {GAMES.map((id) => <button key={id} role="radio" aria-checked={game === id} onClick={() => { setGame(id); setRules(''); }} className={chip(game === id)}>{GAME_LABEL[id]}</button>)}
      </div>
      {tab === 'players' && openRulesets(game).length > 0 && (
        <label className="mt-4 flex items-center gap-2 text-sm text-bone-2">
          Rules
          <select value={openRulesets(game).find((r) => ratingKey(game, { ruleset: r.id }) === key)?.id} onChange={(e) => setRules(e.target.value)} className="rounded-full border border-line bg-raised px-3 py-2 text-sm text-bone focus:border-brass">
            {openRulesets(game).map((r) => <option key={r.id} value={r.id}>{rulesetLabel(r)}</option>)}
          </select>
        </label>
      )}
      <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface" role="tabpanel">
        {err && <div className="p-5"><ErrorState onRetry={() => setAttempt((a) => a + 1)}>{err}</ErrorState></div>}
        {!err && (tab === 'players' ? rows : circuits) === null && <div className="px-5 py-6"><Loading label="Loading rankings" lines={4} /></div>}
        {!err && tab === 'players' && rows?.length === 0 && (
          <EmptyState title="No rated matches yet" action={<LinkButton href={`/home?game=${game}${rules ? `&rules=${rules}` : ''}#online`} variant="primary">Find a rated match</LinkButton>}>
            The first rated quick match in this game puts both players on the board.
          </EmptyState>
        )}
        {!err && tab === 'players' && rows && rows.length > 0 && (
          <ol className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                <span className="font-mono text-sm text-muted">{i + 1}</span>
                <Link href={`/players/${r.id}`} className="flex min-w-0 items-center gap-3 hover:text-brass"><Avatar user={r} /> <span className="truncate">{r.name}</span></Link>
                <span className="font-mono text-sm"><span className="text-bone">{r.rating}</span> <span className="text-muted">· {r.wins}W {r.losses}L {r.draws}D</span></span>
              </li>
            ))}
          </ol>
        )}
        {!err && tab === 'circuits' && ranked && (
          <div className="overflow-x-auto px-5 py-3">
            <table className="w-full text-sm">
              <thead className="text-left font-mono text-[11px] text-muted"><tr><th className="py-1.5 font-normal">Circuit</th>{['Titles', 'Wins', 'Win rate', 'Plays'].map((h) => <th key={h} className="pl-3 text-right font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {ranked.map((c, i) => (
                  <tr key={c.id} className="border-t border-line">
                    <td className="py-2.5"><span className="mr-2 font-mono text-xs text-muted">{i + 1}</span><Link href={`/circuits/${c.id}`} className="hover:text-brass">{c.name} <span className="text-muted">#{c.id}</span></Link></td>
                    {[c.league.titles, c.league.wins, c.league.played ? `${Math.round(rate(c) * 100)}%` : '–', c.plays].map((v, k) => <td key={k} className="pl-3 text-right font-mono text-bone-2">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

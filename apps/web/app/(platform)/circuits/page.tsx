'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PERSONALITIES, FEATURE_GUIDE, KAVREN_PROCESSOR, PUBLISHED_CIRCUITS, makePersonality, stats } from '@kavren/circuits';
import type { GameId } from '@kavren/engine';
import { api } from '@/lib/api';
import type { CommunityRow } from '@/components/play/community';
import { playHref, type CircuitStat } from '@/lib/league';
import { EmptyState, ErrorState, Loading, LinkButton, Pill } from '@/components/ui';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

type Sort = 'newest' | 'oldest' | 'gates' | 'name';

interface Entry {
  key: string;
  kind: 'kavren' | 'community';
  id: number;
  name: string;
  game: GameId;
  about: string;
  weights: number[];
  gates: number;
  bytes: number;
  outputs: number;
  tx: string | null;
  author: string | null;
  authorName: string | null;
  play: string;
}

function Weights({ game, weights }: { game: GameId; weights: number[] }) {
  const max = 15;
  return (
    <ul className="mt-3 space-y-1" aria-label="What it values">
      {FEATURE_GUIDE[game].map((f, i) => (
        <li key={f.label} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-[11px]">
          <span className="truncate text-muted">{f.label}</span>
          <span className="relative h-1.5 rounded-full bg-raised">
            <span
              className="absolute top-0 h-full rounded-full"
              style={weights[i] >= 0
                ? { left: '50%', width: `${(weights[i] / max) * 50}%`, background: 'var(--color-win)' }
                : { right: '50%', width: `${(-weights[i] / max) * 50}%`, background: 'var(--color-ember)' }}
            />
            <span className="absolute left-1/2 top-[-2px] h-[10px] w-px bg-line-strong" />
          </span>
          <span className="text-right font-mono text-bone-2">{weights[i] > 0 ? '+' : ''}{weights[i]}</span>
        </li>
      ))}
    </ul>
  );
}

function Card({ e, s }: { e: Entry; s?: CircuitStat }) {
  const owner = s?.owner ?? e.author;
  const link = 'underline decoration-line-strong underline-offset-4 hover:text-brass';
  return (
    <li className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold"><Link href={`/circuits/${e.id}`} className="hover:text-brass">{e.name}</Link></p>
          <p className="text-xs text-muted">{GAME_NAME[e.game]} · {e.kind === 'kavren' ? 'by Kavren' : <>by {e.authorName ?? 'a player'}</>}</p>
        </div>
        <Pill tone={e.kind === 'kavren' ? 'info' : 'live'}>#{e.id}</Pill>
      </div>
      <p className="mt-1 text-xs text-muted">
        {owner && <>Owner <a className={`font-mono ${link}`} href={`${EXPLORER}/address/${owner}`} target="_blank" rel="noopener noreferrer">{short(owner)}</a></>}
        {s && <>{owner && ' · '}{s.plays} {s.plays === 1 ? 'play' : 'plays'}{s.league.played > 0 && <> · league {s.league.wins}W {s.league.draws}D {s.league.losses}L</>}{s.league.titles > 0 && <span className="text-brass"> · {s.league.titles}× champion</span>}</>}
      </p>
      <p className="mt-2 text-xs text-bone-2">{e.about}</p>
      <Weights game={e.game} weights={e.weights} />
      <details className="group mt-3 rounded-lg border border-line bg-raised/40 px-3 py-2 text-xs">
        <summary className="cursor-pointer list-none font-semibold text-bone-2 marker:hidden">
          <span className="inline-block transition-transform group-open:rotate-90">›</span> Specs and on-chain record
        </summary>
        <dl className="mt-2 grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 font-mono text-[11px]">
          <dt className="text-muted">Circuit id</dt><dd>#{e.id} on the Kavren processor</dd>
          <dt className="text-muted">Size</dt><dd>{e.gates} NAND gates · {e.bytes} B netlist</dd>
          <dt className="text-muted">Inputs</dt><dd>8 move features in · {e.outputs}-bit score out</dd>
          <dt className="text-muted">Owner</dt>
          <dd>{owner ? <a className={link} href={`${EXPLORER}/address/${owner}`} target="_blank" rel="noopener noreferrer">{short(owner)} ↗</a> : 'Kavren'}</dd>
          <dt className="text-muted">Tapeout</dt>
          <dd>{e.tx ? <a className={link} href={`${EXPLORER}/tx/${e.tx}`} target="_blank" rel="noopener noreferrer">{short(e.tx)} ↗</a> : 'not recorded'}</dd>
          <dt className="text-muted">Processor</dt>
          <dd><a className={link} href={`${EXPLORER}/address/${KAVREN_PROCESSOR.circuits}`} target="_blank" rel="noopener noreferrer">{short(KAVREN_PROCESSOR.circuits)} ↗</a></dd>
        </dl>
      </details>
      <div className="mt-auto flex flex-wrap items-center gap-4 pt-4 text-sm">
        <Link className="font-semibold text-brass hover:text-brass-bright" href={e.play}>Play it →</Link>
        <Link className="text-bone-2 hover:text-bone" href={`/circuits/${e.id}`}>Record</Link>
        <Link className="text-bone-2 hover:text-bone" href={`/studio?game=${e.game}&w=${e.weights.join(',')}`}>Remix in Studio</Link>
      </div>
    </li>
  );
}

export default function CircuitsPage() {
  const [game, setGame] = useState<GameId | 'all'>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const [community, setCommunity] = useState<CommunityRow[] | null>(null);
  const [err, setErr] = useState(false);
  const [nums, setNums] = useState<Map<number, CircuitStat>>(new Map());

  const load = useCallback(() => {
    setErr(false);
    setCommunity(null);
    api<CommunityRow[]>('/api/circuits').then(setCommunity).catch(() => setErr(true));
    api<CircuitStat[]>('/api/circuits/stats').then((r) => setNums(new Map(r.map((x) => [x.id, x])))).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const kavren = useMemo<Entry[]>(
    () =>
      PERSONALITIES.map((p) => {
        const rec = PUBLISHED_CIRCUITS.find((c) => c.id === p.onchain?.id);
        const st = stats(p);
        return {
          key: p.key, kind: 'kavren', id: Number(p.onchain?.id ?? 0), name: p.name, game: p.game, about: p.blurb, weights: p.scorer.weights,
          gates: rec?.gates ?? st.gates, bytes: st.bytes, outputs: st.outputs, tx: p.onchain?.tx ?? null, author: null, authorName: null, play: playHref(p.game, Number(p.onchain?.id ?? 0), true),
        };
      }),
    [],
  );
  const theirs = useMemo<Entry[]>(
    () =>
      (community ?? []).map((c) => ({
        key: `community:${c.id}`, kind: 'community', id: c.id, name: c.name, game: c.game,
        about: `Published ${new Date(c.created_at).toLocaleDateString()}.`, weights: c.weights, gates: c.gates,
        ...(({ bytes, outputs }) => ({ bytes, outputs }))(stats(makePersonality(c.game, c.name, c.weights))), tx: c.tx, author: c.author_address, authorName: c.author_name,
        play: `/play/${c.game}?opponent=community:${c.id}`,
      })),
    [community],
  );

  const filter = useCallback(
    (list: Entry[]) => {
      const needle = q.trim().toLowerCase();
      const out = list.filter(
        (e) =>
          (game === 'all' || e.game === game) &&
          (!needle || [e.name, e.authorName ?? '', e.author ?? '', GAME_NAME[e.game], `#${e.id}`].some((s) => s.toLowerCase().includes(needle))),
      );
      const by: Record<Sort, (a: Entry, b: Entry) => number> = {
        newest: (a, b) => b.id - a.id,
        oldest: (a, b) => a.id - b.id,
        gates: (a, b) => a.gates - b.gates,
        name: (a, b) => a.name.localeCompare(b.name),
      };
      return out.sort(by[sort]);
    },
    [game, q, sort],
  );
  const mine = filter(kavren);
  const others = filter(theirs);
  const popular = [...nums.values()].filter((c) => c.plays > 0 && (game === 'all' || c.game === game)).sort((a, b) => b.plays - a.plays || b.league.wins - a.league.wins).slice(0, 5);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Circuit Gallery</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">Opponents on X Layer</h1>
      <p className="mt-4 max-w-2xl text-bone-2">
        Every opponent here is a circuit on the Kavren processor. Its weights are exactly what it was built from, checked against the chain. Play one, or remix it in the Studio.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Game">
        {(['all', 'chess', 'checkers', 'ludo', 'pool'] as const).map((g) => (
          <button key={g} role="radio" aria-checked={game === g} onClick={() => setGame(g)} className={`rounded-full px-4 py-2 text-sm font-semibold ${game === g ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>
            {g === 'all' ? 'All' : GAME_NAME[g]}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, author, address or #id"
          aria-label="Search circuits"
          className="w-full rounded-full border border-line bg-raised px-4 py-2 text-sm text-bone placeholder:text-muted focus:border-brass sm:w-auto sm:min-w-0 sm:max-w-sm sm:flex-1"
        />
        <label className="flex items-center gap-2 text-sm text-bone-2">
          <span className="sr-only sm:not-sr-only">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-full border border-line bg-raised px-3 py-2 text-sm text-bone focus:border-brass">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="gates">Smallest circuit</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
        <LinkButton href="/studio" variant="secondary" className="sm:ml-auto">Build your own →</LinkButton>
      </div>

      {popular.length > 0 && (
        <>
          <h2 className="eyebrow mt-10">Most played circuits</h2>
          <ol className="mt-4 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface px-5">
            {popular.map((c, i) => (
              <li key={c.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                <span className="min-w-0 truncate"><span className="mr-3 font-mono text-xs text-muted">{i + 1}</span><Link href={`/circuits/${c.id}`} className="font-semibold hover:text-brass">{c.name} #{c.id}</Link> <span className="text-muted">· {GAME_NAME[c.game]} · by {c.author ?? 'a player'}</span></span>
                <span className="shrink-0 font-mono text-xs text-bone-2">{c.plays} {c.plays === 1 ? 'play' : 'plays'}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      <h2 className="eyebrow mt-10">From the community {community && <span className="text-muted">· {others.length}</span>}</h2>
      {err && <div className="mt-4"><ErrorState onRetry={load}>Could not load community circuits from the game server.</ErrorState></div>}
      {!err && community === null && <div className="mt-4"><Loading label="Loading community circuits" lines={2} /></div>}
      {community && others.length === 0 && (
        <div className="mt-4 rounded-[var(--radius-card)] border border-line bg-surface">
          {theirs.length === 0 ? (
            <EmptyState title="No community circuits yet" action={<LinkButton href="/studio" variant="primary">Open Circuit Studio</LinkButton>}>
              Be the first: tune an opponent in the Studio and publish it under your name.
            </EmptyState>
          ) : (
            <EmptyState title="Nothing matches">Try another search or game.</EmptyState>
          )}
        </div>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((e) => <Card key={e.key} e={e} s={nums.get(e.id)} />)}
      </ul>

      <h2 className="eyebrow mt-12">Kavren opponents <span className="text-muted">· {mine.length}</span></h2>
      {mine.length === 0 && <p className="mt-4 text-sm text-muted">Nothing matches.</p>}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mine.map((e) => <Card key={e.key} e={e} s={nums.get(e.id)} />)}
      </ul>
    </section>
  );
}

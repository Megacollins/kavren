'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { chess, checkers, ludo, pool, type GameId } from '@kavren/engine';
import { engineFor, ratingKey } from '@kavren/engine';
import { RulesetPicker } from '@/components/ruleset-picker';
import { openRulesets, useRuleset } from '@/lib/rulesets';
import { playChoice, turnOf, FEATURE_GUIDE, templatesFor, makePersonality, stats, testMatch, candidatesFor, decide, type Personality, type TestResult } from '@kavren/circuits';
import { PublishPanel } from '@/components/studio/publish';

const GAMES: [GameId, string][] = [['chess', 'Chess'], ['checkers', 'Checkers'], ['ludo', 'Ludo'], ['pool', '8-Ball Pool']];
const TEST_GAMES: Record<GameId, number> = { chess: 10, checkers: 20, ludo: 20, pool: 6 };

/** A few positions from the middle of real games, made by letting two templates play from a seed. */
async function samplePositions(game: GameId, a: Personality, b: Personality, ruleset?: string): Promise<any[]> {
  const out: any[] = [];
  if (ratingKey(game, { ruleset }) !== game) {
    const config = { ruleset, players: 2 };
    const e = engineFor(game, config);
    for (let k = 0; k < 4; k++) {
      const seed = `studio-sample-${game}-${k}`;
      let s = e.init(config, seed);
      for (let i = 0; i < 600 && e.toAct(s) !== null; i++) {
        const t = turnOf(e, game, s);
        if ('candidates' in t && i > [6, 14, 22, 30][k]) { out.push(s); break; }
        s = playChoice(e, s, 'forced' in t ? t.forced : (await decide(e.toAct(s) === 0 ? a : b, t.candidates, seed, i)).action);
      }
    }
    return out;
  }
  for (let k = 0; k < 4; k++) {
    const seed = `studio-sample-${game}-${k}`;
    const stopAt = [6, 12, 18, 24][k];
    const seat = (n: number) => (n === 0 ? a : b);
    if (game === 'chess') {
      let s = chess.init({}, seed);
      for (let i = 0; i < stopAt && chess.toAct(s) !== null; i++) s = chess.apply(s, (await decide(seat(i % 2), candidatesFor('chess', s), seed, i)).action);
      if (chess.toAct(s) !== null) out.push(s);
    } else if (game === 'checkers') {
      let s = checkers.init({}, seed);
      for (let i = 0; i < stopAt && checkers.toAct(s) !== null; i++) s = checkers.apply(s, (await decide(seat(s.turn), candidatesFor('checkers', s), seed, i)).action);
      if (checkers.toAct(s) !== null) out.push(s);
    } else if (game === 'ludo') {
      let s = ludo.init({ players: 2 }, seed);
      for (let i = 0; i < 400 && ludo.toAct(s) !== null; i++) {
        const legal = ludo.legalActions(s);
        if (legal[0].t === 'move' && legal.length >= 2 && i > stopAt * 4) { out.push(s); break; }
        s = legal[0].t !== 'move' || legal.length === 1 ? ludo.apply(s, legal[0]) : ludo.apply(s, ludo.decode((await decide(seat(s.turn), candidatesFor('ludo', s), seed, i)).action));
      }
    } else {
      let s = pool.init({}, seed);
      for (let i = 0; i < Math.ceil(stopAt / 6) && !s.result; i++) s = pool.apply(s, (await decide(seat(s.turn), candidatesFor('pool', s), seed, i)).action);
      if (!s.result) out.push(s);
    }
  }
  return out;
}

export default function StudioPage() {
  const [game, setGame] = useState<GameId>('checkers');
  const templates = useMemo(() => templatesFor(game), [game]);
  const [base, setBase] = useState<string>(templates[0].key);
  const [weights, setWeights] = useState<number[]>(templates[0].scorer.weights.slice());
  const [name, setName] = useState('');
  const [rules, setRules] = useRuleset(game);
  const [samples, setSamples] = useState<any[] | null>(null);
  const [result, setResult] = useState<(TestResult & { vs: string }) | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const run = useRef(0);
  const incoming = useRef<{ game: GameId; w: number[] } | null | undefined>(undefined);

  const template = templates.find((t) => t.key === base) ?? templates[0];
  const mine = useMemo(() => makePersonality(game, name || 'My circuit', weights), [game, name, weights]);
  const st = stats(mine);
  const changed = weights.some((w, i) => w !== template.scorer.weights[i]);

  useEffect(() => {
    // A remix link from the gallery: read it once, switch game first if needed.
    if (incoming.current === undefined) {
      const q = new URLSearchParams(window.location.search);
      const g = q.get('game') as GameId | null;
      const w = (q.get('w') ?? '').split(',').filter(Boolean).map(Number);
      incoming.current = g && GAMES.some(([id]) => id === g) && w.length === FEATURE_GUIDE[g].length && w.every((x) => Number.isInteger(x) && x >= -15 && x <= 15) ? { game: g, w } : null;
      if (incoming.current && incoming.current.game !== game) return setGame(incoming.current.game);
      if (!incoming.current && g && g !== game && GAMES.some(([id]) => id === g)) return setGame(g);
    }
    const t = templatesFor(game);
    // Kept until the player picks another game, so a repeated effect run applies it again.
    const remix = incoming.current && incoming.current.game === game ? incoming.current.w : null;
    // A remix is compared against the template it is closest to.
    const dist = (x: Personality) => x.scorer.weights.reduce((d, v, i) => d + Math.abs(v - (remix?.[i] ?? v)), 0);
    setBase((remix ? [...t].sort((x, y) => dist(x) - dist(y))[0] : t[0]).key);
    setWeights(remix ?? t[0].scorer.weights.slice());
    setResult(null);
  }, [game]);

  // The same circuit can be tested on any ruleset of its game.
  useEffect(() => {
    run.current++;
    setProgress(null);
    setResult(null);
    setSamples(null);
    const t = templatesFor(game);
    let live = true;
    samplePositions(game, t[0], t[t.length - 1], rules).then((x) => live && setSamples(x)).catch(() => live && setSamples([]));
    return () => { live = false; };
  }, [game, rules]);

  function pickTemplate(key: string) {
    const t = templates.find((x) => x.key === key)!;
    setBase(key);
    setWeights(t.scorer.weights.slice());
    setResult(null);
  }

  async function runTest() {
    const my = ++run.current;
    setResult(null);
    const n = TEST_GAMES[game];
    setProgress(`Playing game 1 of ${n}…`);
    await new Promise((r) => setTimeout(r, 30));
    const r = await testMatch(game, mine, template, n, `studio:${weights.join(',')}`, (i) => {
      if (run.current === my) setProgress(`Playing game ${i + 2} of ${n}…`);
    }, rules);
    if (run.current !== my) return;
    setProgress(null);
    setResult({ ...r, vs: template.name });
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="eyebrow">Circuit Studio</p>
      <h1 className="display mt-3 text-[2.4rem] sm:text-[3.2rem]">Build an opponent</h1>
      <p className="mt-4 max-w-2xl text-bone-2">
        Start from one of Kavren’s opponents, decide what it should value, test it against the original, then publish it to X Layer as a circuit you own. Anyone can then play it.
      </p>

      <div className="mt-8 flex flex-wrap gap-2" role="radiogroup" aria-label="Game">
        {GAMES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={game === id} onClick={() => { incoming.current = null; setGame(id); }} className={`rounded-full px-4 py-2 text-sm font-semibold ${game === id ? 'bg-brass text-ink' : 'border border-line-strong text-bone'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow">1 · Start from</p>
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <button key={t.key} type="button" onClick={() => pickTemplate(t.key)} aria-pressed={base === t.key} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${base === t.key ? 'bg-raised text-bone ring-1 ring-brass' : 'border border-line text-bone-2'}`}>
                  {t.name} <span className="font-mono text-muted">#{t.onchain?.id.toString()}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="eyebrow mt-6">2 · What it values</p>
          <p className="mt-1 text-xs text-muted">Positive weights attract it to a move, negative ones push it away. −15 to +15.</p>
          <ul className="mt-4 space-y-4">
            {FEATURE_GUIDE[game].map((f, i) => (
              <li key={f.label}>
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor={`w${i}`} className="text-sm font-semibold">{f.label}</label>
                  <span className={`font-mono text-sm ${weights[i] > 0 ? 'text-win' : weights[i] < 0 ? 'text-ember' : 'text-muted'}`}>
                    {weights[i] > 0 ? '+' : ''}{weights[i]}{weights[i] !== template.scorer.weights[i] && <span className="ml-1 text-muted">(was {template.scorer.weights[i]})</span>}
                  </span>
                </div>
                <input id={`w${i}`} type="range" min={-15} max={15} step={1} value={weights[i]} onChange={(e) => { const v = Number(e.target.value); setWeights((w) => w.map((x, j) => (j === i ? v : x))); setResult(null); }} className="mt-1 w-full accent-[var(--color-brass)]" aria-describedby={`h${i}`} />
                <p id={`h${i}`} className="text-xs text-muted">{f.help}</p>
              </li>
            ))}
          </ul>
          <p className="eyebrow mt-8">3 · Name it</p>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="e.g. Back-row Wall" aria-label="Circuit name" className="mt-3 w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-bone focus:border-brass" />
          <p className="mt-1 text-xs text-muted">2–24 characters. This is the name players see in the opponent list.</p>
        </div>

        <div className="space-y-6">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <p className="eyebrow">Specs</p>
            <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-raised p-3"><dt className="text-[11px] text-muted">NAND gates</dt><dd className="display text-2xl">{st.gates}</dd></div>
              <div className="rounded-xl bg-raised p-3"><dt className="text-[11px] text-muted">Netlist</dt><dd className="display text-2xl">{st.bytes}<span className="text-xs text-muted"> B</span></dd></div>
              <div className="rounded-xl bg-raised p-3"><dt className="text-[11px] text-muted">Top score</dt><dd className="display text-2xl">{st.maxScore}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-muted">Compiled in your browser into the exact TAP-02 netlist that would be taped out.</p>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <p className="eyebrow">4 · Test it</p>
            <p className="mt-2 text-sm text-bone-2">Plays {TEST_GAMES[game]} games against {template.name} in your browser, alternating who starts.</p>
            {openRulesets(game).length > 0 && <div className="mt-4"><RulesetPicker game={game} value={rules} onChange={setRules} stack /><p className="mt-2 text-xs text-muted">The circuit is the same on every ruleset: the rules change what it sees, not what you publish.</p></div>}
            <button type="button" onClick={runTest} disabled={!!progress} className="mt-4 rounded-full border border-line-strong px-4 py-2 text-sm font-semibold hover:border-bone-2 disabled:opacity-50">
              {progress ?? `Test against ${template.name}`}
            </button>
            {result && (
              <div className="mt-4" role="status">
                {/* Same weights = same circuit; any gap is dice and move order, so don't call it weaker or stronger. */}
                <p className="display text-xl">{changed ? verdict(result) : `Same as ${result.vs}`}</p>
                <p className="mt-1 text-sm text-bone-2">
                  Against {result.vs}: <span className="text-win">{result.wins} won</span> · <span className="text-ember">{result.losses} lost</span> · {result.draws} drawn, out of {result.games}.
                </p>
                <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-raised">
                  <span className="bg-win" style={{ width: `${(result.wins / result.games) * 100}%` }} />
                  <span className="bg-line-strong" style={{ width: `${(result.draws / result.games) * 100}%` }} />
                  <span className="bg-ember" style={{ width: `${(result.losses / result.games) * 100}%` }} />
                </div>
                {!changed ? (
                  <p className="mt-2 text-xs text-muted">These weights are identical to {result.vs}, so the score above is only luck of the draw and who moved first. Change a weight to see a real difference.</p>
                ) : (
                  <p className="mt-2 text-xs text-muted">Played in your browser with the same circuits. {result.games} games is a small sample, so a gap of a game or two counts as even.</p>
                )}
              </div>
            )}
          </div>

          <Comparison game={game} mine={mine} template={template} samples={samples} />

          <PublishPanel
            p={mine}
            name={name}
            review={{
              game: GAMES.find(([id]) => id === game)![1],
              base: template.name,
              changes: FEATURE_GUIDE[game].map((f, i) => ({ label: f.label, from: template.scorer.weights[i], to: weights[i] })).filter((c) => c.from !== c.to),
              tested: result ? `${verdict(result)} (${result.wins}–${result.losses}${result.draws ? `–${result.draws}` : ''} against ${result.vs})` : null,
            }}
          />
          <p className="text-xs text-muted">Published circuits appear in the <Link href="/circuits" className="text-brass underline underline-offset-4">gallery</Link>.</p>
        </div>
      </div>
    </section>
  );
}

function verdict(r: TestResult) {
  const decided = r.wins + r.losses;
  if (!decided) return 'All drawn';
  // Within a game or two (or a tenth of the games) is noise at these sample sizes.
  if (Math.abs(r.wins - r.losses) <= Math.max(1, Math.round(r.games * 0.1))) return 'About even';
  const share = r.wins / decided;
  if (share >= 0.65) return 'Clearly stronger';
  if (share > 0.5) return 'Slightly stronger';
  if (share > 0.35) return 'Slightly weaker';
  return 'Clearly weaker';
}

function Comparison({ game, mine, template, samples }: { game: GameId; mine: Personality; template: Personality; samples: any[] | null }) {
  const [rows, setRows] = useState<{ mine: string; theirs: string }[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    if (!samples) return;
    Promise.all(
      samples.map(async (s, i) => {
        const c = candidatesFor(game, s);
        const [a, b] = await Promise.all([decide(mine, c, 'compare', i), decide(template, c, 'compare', i)]);
        return { mine: a.label, theirs: b.label };
      }),
    ).then((r) => alive && setRows(r)).catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [game, mine, template, samples]);
  const differ = rows?.filter((r) => r.mine !== r.theirs).length ?? 0;
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <p className="eyebrow">Same position, different choice?</p>
      {!rows && <p className="mt-3 text-sm text-muted">Setting up sample positions…</p>}
      {rows?.length === 0 && <p className="mt-3 text-sm text-muted">Sample positions could not be prepared for this game. The test above still works.</p>}
      {rows && rows.length > 0 && (
        <>
          <p className="mt-2 text-sm text-bone-2">In {rows.length} positions from real games, yours chooses differently {differ === 0 ? 'in none' : `in ${differ}`}.</p>
          <table className="mt-3 w-full text-left font-mono text-xs">
            <thead><tr className="text-muted"><th className="py-1 font-normal">#</th><th className="font-normal">Yours</th><th className="font-normal">{template.name}</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1.5 text-muted">{i + 1}</td>
                  <td className={r.mine !== r.theirs ? 'text-brass' : ''}>{r.mine}</td>
                  <td className="text-bone-2">{r.theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

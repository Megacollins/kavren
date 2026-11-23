import Link from 'next/link';
import { HeroReplay } from '@/components/hero-replay';
import { ButtonLink, SectionHead } from '@/components/brand';
import { PoolTableArt, CheckersArt, LudoArt } from '@/components/game-art';
import { ChessBoard } from '@/components/chess-board';
import { KAVREN_PROCESSOR, PUBLISHED_CIRCUITS } from '@kavren/circuits/deployment';
import { Faq } from '@/components/faq';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';

const GAMES = [
  {
    id: 'pool',
    name: '8-Ball Pool',
    blurb: 'A full 3D table. Aim, set power, put spin on the cue ball, and play the angles.',
    modes: ['Practice', 'Online', 'Private room', 'vs Circuit'],
    players: '2 players',
    Art: PoolTableArt,
  },
  {
    id: 'chess',
    name: 'Chess',
    blurb: 'Standard rules with clocks: castling, en passant, promotion, every draw rule.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Replays'],
    players: '2 players',
    Art: null,
  },
  {
    id: 'checkers',
    name: 'Checkers',
    blurb: 'Forced captures, multi-jumps and kings. Short games, sharp tactics.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Replays'],
    players: '2 players',
    Art: CheckersArt,
  },
  {
    id: 'ludo',
    name: 'Ludo',
    blurb: 'Four colours, one die, and every decision about which token to move.',
    modes: ['Online', 'Private room', 'vs Circuits', 'Family table'],
    players: '2–4 players',
    Art: LudoArt,
  },
] as const;

const PERSONALITIES = [
  { name: 'Aggressor', line: 'Takes material, gives check, accepts risk to keep the initiative.', status: 'live' },
  { name: 'Guardian', line: 'Refuses to leave pieces hanging. Patient, solid, hard to break.', status: 'live' },
  { name: 'Strategist', line: 'Plays for position: centre, development, long-term structure.', status: 'soon' },
  { name: 'Trickster', line: 'Remembers its last choice and varies its play so you cannot read it.', status: 'soon' },
  { name: 'Balanced', line: 'A fair, even opponent. The best place to start.', status: 'soon' },
] as const;

const FEATURES = [
  { t: 'Play anyone', d: 'Quick match against players worldwide, or a private room with a link you send to friends.' },
  { t: 'Circuit opponents', d: 'Bots whose decision logic is a real circuit published on X Layer. Anyone can check how they choose.' },
  { t: 'Circuit Studio', d: 'Pick a template, adjust what your opponent values, test it on real positions, then publish it as your own.' },
  { t: 'Tournaments and rankings', d: 'Seasonal brackets and a rating for every game, with results recorded where they cannot be quietly edited.' },
  { t: 'Replays', d: 'Every match is a list of moves, so you can scrub back through any game, yours or anyone’s.' },
  { t: 'One profile', d: 'One name, avatar and history across all four games. No wallet unless you want one.' },
];

const STEPS = [
  { t: 'Pick a name', d: 'Start as a guest in a second. Make it a full account later to keep your history.' },
  { t: 'Choose a game', d: 'Pool, chess, checkers or Ludo. Each one has its own rules page and controls guide.' },
  { t: 'Find an opponent', d: 'Quick match, a friend’s room link, or a circuit opponent at the level you want.' },
  { t: 'Play', d: 'Your match saves as a replay. Ranked games move your rating.' },
];

export default function Home() {
  return (
    <>
      {/* 2 · HERO */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="felt pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-[.22] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[0.85fr_1.25fr] lg:items-center lg:gap-12 lg:pt-20">
          <div className="animate-rise">
            <p className="eyebrow">Pool · Chess · Checkers · Ludo</p>
            <h1 className="display mt-5 text-[2.9rem] sm:text-[4rem] lg:text-[4.1rem]">
              Your table.<br />
              Any opponent.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-bone-2">
              Four classic games in one place. Play friends, players worldwide, or opponents whose every decision is a program anyone can inspect.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/play" className="px-6 py-3 text-base">Play Now</ButtonLink>
              <ButtonLink href="/#games" variant="ghost" className="px-6 py-3 text-base">Explore Games</ButtonLink>
            </div>
            <p className="mt-6 text-sm text-muted">Free to play. No wallet needed.</p>
          </div>
          <div className="animate-rise [animation-delay:120ms]">
            <HeroReplay />
            <p className="mt-3 text-xs leading-relaxed text-muted">
              A real game between two Kavren circuit opponents. Each move above was scored by its circuit on X Layer.
            </p>
          </div>
        </div>
      </section>

      {/* 3 · ABOUT */}
      <section id="about" className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <SectionHead eyebrow="About Kavren" title={<>Classic games.<br />A new kind of rival.</>} />
          <div className="space-y-5 text-base leading-relaxed text-bone-2">
            <p>
              Kavren is a home for the games people already love: pool, chess, checkers and Ludo, with one profile, one friends list and one history across all of them.
            </p>
            <p>
              Alongside human players you will meet <span className="text-bone">circuit opponents</span>. Each one is a small program, built from logic gates, that decides how it plays: what it values, what risks it takes. Its program is published openly, so its choices can be checked rather than taken on trust.
            </p>
            <p>
              You can play them, study them, and build your own: pick a style, tune it, test it, and put it on the table for others to beat.
            </p>
          </div>
        </div>
      </section>

      {/* 4 · SHOWCASE + 5 · LIBRARY */}
      <section id="games" className="border-t border-line bg-ink-2">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionHead eyebrow="Game library" title="Four games, one table">
            Pool is the showpiece. Chess, checkers and Ludo are clean, fast and built for long sessions.
          </SectionHead>

          <article className="mt-12 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
            <div className="grid lg:grid-cols-[1.4fr_1fr]">
              <div className="felt flex items-center justify-center p-6 sm:p-10">
                <PoolTableArt className="w-full max-w-[560px] drop-shadow-[0_18px_30px_rgba(0,0,0,.45)]" />
              </div>
              <GameCopy g={GAMES[0]} />
            </div>
          </article>

          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {GAMES.slice(1).map((g) => (
              <article key={g.id} className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
                <div className="bg-raised p-6">
                  {g.id === 'chess' ? (
                    <ChessBoard fen="r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" label="Chess, Italian Game" />
                  ) : g.Art ? (
                    <g.Art className="aspect-square w-full rounded-[10px]" />
                  ) : null}
                </div>
                <GameCopy g={g} compact />
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6 · FEATURES */}
      <section id="features" className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionHead eyebrow="Platform" title="Everything around the game" />
          <dl className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.t} className="bg-ink p-6">
                <dt className="text-base font-semibold">{f.t}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-bone-2">{f.d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 7 · CIRCUIT OPPONENTS */}
      <section id="circuits" className="border-t border-line bg-ink-2">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <SectionHead eyebrow="Circuit opponents" title="Opponents with a published mind">
              A circuit opponent looks at every legal move, rates each one by what it cares about, and plays the best. That rating is done by a circuit stored on X Layer, so anyone can run it and get the same answer.
            </SectionHead>
            <ul className="mt-8 space-y-3 text-sm text-bone-2">
              <li className="flex gap-3"><Dot /> Same position, same choice. Nothing hidden, nothing random unless the circuit says so.</li>
              <li className="flex gap-3"><Dot /> Each personality is a different circuit, not a different label.</li>
              <li className="flex gap-3"><Dot /> Build your own in the Circuit Studio and publish it under your name.</li>
            </ul>
            <p className="mt-8 font-mono text-xs text-muted">
              Kavren processor{' '}
              <a className="text-bone-2 underline decoration-line-strong underline-offset-4 hover:text-brass" href={`${EXPLORER}/address/${KAVREN_PROCESSOR.circuits}`} target="_blank" rel="noopener noreferrer">
                {KAVREN_PROCESSOR.circuits}
              </a>
            </p>
          </div>
          <ul className="grid gap-3" aria-label="Opponent personalities">
            {PERSONALITIES.map((p) => {
              const onchain = PUBLISHED_CIRCUITS.filter((c) => c.name === p.name);
              return (
                <li key={p.name} className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="mt-1 text-sm text-bone-2">{p.line}</p>
                    </div>
                    {!onchain.length && (
                      <span className="shrink-0 rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-muted">in the workshop</span>
                    )}
                  </div>
                  {onchain.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`${p.name} circuits on X Layer`}>
                      {onchain.map((c) => (
                        <li key={c.id.toString()}>
                          <a
                            href={`${EXPLORER}/tx/${c.tx}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block rounded-full border border-felt-light/60 bg-felt-deep px-2.5 py-1 font-mono text-[10px] text-win hover:border-win"
                          >
                            {c.game} · #{c.id.toString()} ↗
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 8 · HOW TO PLAY */}
      <section id="how" className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionHead eyebrow="How it works" title="From name to first match in under a minute" />
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.t} className="border-t border-line-strong pt-5">
                <span className="font-mono text-xs text-brass">0{i + 1}</span>
                <p className="mt-2 text-lg font-semibold">{s.t}</p>
                <p className="mt-2 text-sm leading-relaxed text-bone-2">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 grid gap-6 rounded-[var(--radius-card)] border border-line bg-surface p-6 md:grid-cols-[1fr_2fr] md:p-8">
            <div>
              <p className="eyebrow">Optional</p>
              <p className="mt-2 text-lg font-semibold">Wallet features</p>
            </div>
            <p className="text-sm leading-relaxed text-bone-2">
              Everything above works without a wallet. Connect one only when you want to publish your own circuit opponent, own it, or enter a tournament whose results are recorded on X Layer. Kavren never asks for a wallet to play, and there is no real-money wagering.
            </p>
          </div>
        </div>
      </section>

      {/* 9 · COMPETITIVE PREVIEW */}
      <section id="tournaments" className="border-t border-line bg-ink-2">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1fr]">
          <SectionHead eyebrow="Tournaments and rankings" title="Climb, compete, keep the record">
            Every game has its own rating. Seasonal tournaments run brackets for each game, with entries and results written to X Layer so standings cannot be rewritten after the fact.
          </SectionHead>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <p className="text-sm font-semibold">Leaderboard</p>
              <Link href="/leaderboard" className="text-xs text-bone-2 hover:text-bone">Full leaderboard →</Link>
            </div>
            <div className="px-5 py-12 text-center">
              <p className="font-semibold">Season one has not started</p>
              <p className="mx-auto mt-2 max-w-xs text-sm text-muted">Rankings appear here from the first rated match. No placeholder names, only real results.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 10 · FAQ */}
      <section id="faq" className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
          <SectionHead eyebrow="FAQ" title="Questions, answered" />
          <Faq />
        </div>
      </section>

      {/* 11 · FINAL CTA */}
      <section className="relative overflow-hidden border-t border-line">
        <div aria-hidden="true" className="felt absolute inset-0 opacity-90" />
        <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-center md:justify-between">
          <h2 className="display text-[2.4rem] sm:text-[3.2rem]">The table is set.</h2>
          <ButtonLink href="/play" className="px-7 py-3.5 text-base">Play Now</ButtonLink>
        </div>
      </section>
    </>
  );
}

function Dot() {
  return <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brass" />;
}

function GameCopy({ g, compact = false }: { g: (typeof GAMES)[number]; compact?: boolean }) {
  return (
    <div className={`flex flex-1 flex-col ${compact ? 'p-6' : 'p-6 sm:p-10'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={`display ${compact ? 'text-2xl' : 'text-3xl sm:text-4xl'}`}>{g.name}</h3>
        <span className="font-mono text-[11px] text-muted">{g.players}</span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-bone-2">{g.blurb}</p>
      <ul className="mt-5 flex flex-wrap gap-2" aria-label={`${g.name} modes`}>
        {g.modes.map((m) => (
          <li key={m} className="rounded-full border border-line px-2.5 py-1 text-xs text-bone-2">{m}</li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        <Link href={`/play/${g.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brass hover:text-brass-bright">
          Play {g.name} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}

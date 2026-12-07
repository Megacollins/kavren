import Link from 'next/link';
import { HeroReplay } from '@/components/hero-replay';
import { ButtonLink, SectionHead } from '@/components/brand';
import { PoolTableArt, CheckersArt, LudoArt } from '@/components/game-art';
import { ChessBoard } from '@/components/chess-board';
import { KAVREN_PROCESSOR, PUBLISHED_CIRCUITS } from '@kavren/circuits/deployment';
import { Faq } from '@/components/faq';
import { LiveCompetition } from '@/components/live-competition';
import { LeagueTeaser } from '@/components/league-teaser';
import { StatsStrip } from '@/components/stats-strip';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';

const GAMES = [
  {
    id: 'pool',
    name: '8-Ball Pool',
    blurb: 'A full 3D table. Aim, set power, put spin on the cue ball, and play the angles.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Same device'],
    players: '2 players',
  },
  {
    id: 'chess',
    name: 'Chess',
    blurb: 'Full standard rules: castling, en passant, promotion and every draw rule. Clocks in online games.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Same device'],
    players: '2 players',
  },
  {
    id: 'checkers',
    name: 'Checkers',
    blurb: 'English on 8×8, or Nigerian Draft on 10×10 with flying kings. Forced captures and sharp tactics either way.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Same device'],
    players: '2 players',
  },
  {
    id: 'ludo',
    name: 'Ludo',
    blurb: 'Classic with one die, or Naija with two you can split between tokens. Every roll is a decision.',
    modes: ['Online', 'Private room', 'vs Circuit', 'Same device'],
    players: '2–4 players',
  },
] as const;

const REGIONAL = [
  {
    name: 'Naija Ludo', region: 'Nigeria · West Africa', href: '/play/ludo?rules=naija',
    points: [
      'Two dice: use each on a different token, or both on one. With 2 players, each player holds two houses.',
      'Capture a token and it goes back to base, while yours finishes straight away.',
      'Only a 6 on one die brings a token out. Two dice that add up to 6 don’t count.',
      'Play your house rules in a private room: blockades, no home without a kill, and more.',
    ],
  },
  {
    name: 'Nigerian Draft', region: 'Nigeria · West Africa', href: '/play/checkers?rules=nigerian',
    points: ['10×10 board with 20 pieces each.', 'Kings fly across the board, and pieces can capture backward.', 'You must capture, but you choose which capture.'],
  },
] as const;

const PERSONALITIES = [
  { name: 'Aggressor', line: 'Goes for captures, checks and pots, and accepts risk to keep the pressure on.', status: 'live' },
  { name: 'Guardian', line: 'Avoids leaving pieces or tokens open to capture, and plays safe when nothing clean is on.', status: 'live' },
  { name: 'Balanced', line: 'Takes what is offered, avoids what is not. The best place to start.', status: 'live' },
] as const;

const FEATURES = [
  { t: 'Play anyone', d: 'Quick match against players worldwide, or a private room with a link you send to friends.' },
  { t: 'Circuit opponents', d: 'Bots whose decision logic is a real circuit published on X Layer. Anyone can check how they choose.' },
  { t: 'Circuit Studio', d: 'Pick a template, adjust what your opponent values, test it on real positions, then publish it as your own.' },
  { t: 'Tournaments', d: 'Single-elimination brackets whose entries, results and champion are recorded on X Layer.' },
  { t: 'Ratings', d: 'A separate Elo rating for every game, moved by rated quick matches.' },
  { t: 'One profile', d: 'One name, avatar and history across all four games. No wallet unless you want one.' },
];

const STUDIO_STEPS = [
  { t: 'Start from a template', d: 'Aggressor or Guardian for chess; Aggressor, Guardian or Balanced for checkers, Ludo and pool.' },
  { t: 'Set what it values', d: 'Weight captures, safety, progress and the rest. The circuit is rebuilt as you go.' },
  { t: 'Test it', d: 'Play test games against the stock circuit and compare which move each picks on the same positions.' },
  { t: 'Publish', d: 'Tape it out on X Layer with your wallet. It joins the gallery and the opponent list.' },
];

const STEPS = [
  { t: 'Pick a name', d: 'Start as a guest in a second. Your profile, ratings and history stay with this device.' },
  { t: 'Choose a game', d: 'Pool, chess, checkers or Ludo, with standard or regional rules.' },
  { t: 'Find an opponent', d: 'Quick match, a friend’s room link, or a circuit opponent with the style you want.' },
  { t: 'Play', d: 'Online matches are saved to your history. Rated games move your rating.' },
];

export default function Home() {
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="felt pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-[.22] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-20 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-14 lg:pt-20">
          <div className="animate-rise">
            <p className="eyebrow">Pool · Chess · Checkers · Ludo</p>
            <h1 className="display mt-5 text-[2.9rem] sm:text-[4rem] lg:text-[4.1rem]">
              Your table.<br />
              Any opponent.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-bone-2">
              Four classic games in one place. Play friends, players worldwide, or opponents whose every decision is a program anyone can inspect.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/home" className="px-8 py-3.5 text-base shadow-[0_10px_30px_-10px_rgb(212_162_76/.7)]">Play Now</ButtonLink>
              <ButtonLink href="/home#online" variant="ghost" className="px-6 py-3.5 text-base">Play a friend</ButtonLink>
            </div>
            <p className="mt-6 text-sm text-muted">Free to play. No wallet needed.</p>
          </div>
          <nav aria-label="Choose a game" className="animate-rise grid grid-cols-3 gap-3 [animation-delay:120ms] sm:gap-4">
            <HeroTile id="pool" name="8-Ball Pool" note="3D table" wide>
              <div className="felt flex items-center justify-center px-4 py-5 sm:px-8 sm:py-7">
                <PoolTableArt className="w-full max-w-[460px] drop-shadow-[0_14px_24px_rgba(0,0,0,.45)]" />
              </div>
            </HeroTile>
            <HeroTile id="chess" name="Chess">
              <div className="bg-raised p-2.5 sm:p-3"><ChessBoard fen="r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" label="Chess board" /></div>
            </HeroTile>
            <HeroTile id="checkers" name="Checkers">
              <div className="bg-raised p-2.5 sm:p-3"><CheckersArt className="aspect-square w-full rounded-[8px]" /></div>
            </HeroTile>
            <HeroTile id="ludo" name="Ludo">
              <div className="bg-raised p-2.5 sm:p-3"><LudoArt className="aspect-square w-full rounded-[8px]" /></div>
            </HeroTile>
          </nav>
        </div>
      </section>

      <StatsStrip />

      {/* GAME LIBRARY */}
      <section id="games" className="border-t border-line bg-ink-2">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionHead eyebrow="Game library" title="Four games, one table">
            Pool is the showpiece. Chess, checkers and Ludo are clean, fast and built for long sessions.
          </SectionHead>

          <div className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {GAMES.map((g) => (
              <article key={g.id} className="flex flex-col bg-surface">
                <GameCopy g={g} compact />
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* REGIONAL RULES */}
      <section id="rules" className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionHead eyebrow="Regional rules" title="Play it your way">
            The same game isn’t played the same way everywhere. Pick the version you grew up with; each has its own matches and ratings. Standard rules are always there, and Nigeria is our first region, with more to come.
          </SectionHead>
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {REGIONAL.map((r) => (
              <div key={r.href} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-6">
                <p className="eyebrow">{r.region}</p>
                <h3 className="display mt-2 text-2xl">{r.name}</h3>
                <ul className="mt-4 space-y-2 text-sm text-bone-2">{r.points.map((p) => <li key={p} className="flex gap-3"><Dot />{p}</li>)}</ul>
                <Link href={r.href} className="mt-6 text-sm font-semibold text-brass hover:text-brass-bright">Play {r.name} →</Link>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted">Coming next: International Draughts (10×10) and more regional Ludo rules.</p>
        </div>
      </section>

      {/* ABOUT */}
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

      {/* CIRCUIT OPPONENTS */}
      <section id="circuits" className="border-t border-line bg-ink-2">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <SectionHead eyebrow="Circuit opponents" title="Opponents with a published mind">
              A circuit opponent looks at every legal move, rates each one by what it cares about, and plays the best. That rating is done by a circuit stored on X Layer, so anyone can run it and get the same answer.
            </SectionHead>
            <ul className="mt-8 space-y-3 text-sm text-bone-2">
              <li className="flex gap-3"><Dot /> Same position, same circuit, same choice. Ties are broken by the match seed, so even that can be replayed.</li>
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
          <div>
            <HeroReplay />
            <p className="mt-3 text-xs leading-relaxed text-muted">
              A real game between two Kavren circuit opponents. Each move was scored by its circuit on X Layer.
            </p>
          </div>
          <div className="lg:col-span-2">
          <ul className="grid gap-3 md:grid-cols-3" aria-label="Opponent personalities">
            {PERSONALITIES.map((p) => {
              const onchain = PUBLISHED_CIRCUITS.filter((c) => c.name === p.name);
              return (
                <li key={p.name} className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="mt-1 text-sm text-bone-2">{p.line}</p>
                    </div>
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
        </div>
      </section>

      {/* STUDIO */}
      <section id="studio" className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-end">
            <SectionHead eyebrow="Circuit Studio" title="Build the opponent you want to beat">
              Start from a stock circuit, change what it values, and watch how its choices change on real positions. When you like it, publish it to X Layer under your name and anyone can play it.
            </SectionHead>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <ButtonLink href="/studio" className="px-6 py-3 text-base">Open the Studio</ButtonLink>
              <ButtonLink href="/circuits" variant="ghost" className="px-6 py-3 text-base">Browse circuits</ButtonLink>
            </div>
          </div>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {STUDIO_STEPS.map((s, i) => (
              <li key={s.t} className="bg-ink p-6">
                <span className="font-mono text-xs text-brass">0{i + 1}</span>
                <p className="mt-2 text-base font-semibold">{s.t}</p>
                <p className="mt-2 text-sm leading-relaxed text-bone-2">{s.d}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted">Building and testing are free and need no wallet. Publishing needs one, and costs TapeOut’s 0.0013 OKB fee plus gas, plus transistors (free from the Kavren faucet when stocked, otherwise 0.01 BEM).</p>
        </div>
      </section>

      {/* COMPETITIVE PREVIEW */}
      <section id="tournaments" className="border-t border-line bg-ink-2">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1fr]">
          <SectionHead eyebrow="Tournaments" title="Climb, compete, keep the record">
            Every game has its own rating, moved by rated quick matches. Tournaments are single-elimination brackets whose entries, results and champion are written to X Layer, so the record cannot be quietly changed afterwards.
          </SectionHead>
          <div><LiveCompetition /><LeagueTeaser compact /></div>
        </div>
      </section>

      {/* FEATURES */}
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

      {/* HOW TO PLAY */}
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

      {/* FAQ */}
      <section id="faq" className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
          <SectionHead eyebrow="FAQ" title="Questions, answered" />
          <Faq />
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="relative overflow-hidden border-t border-line">
        <div aria-hidden="true" className="felt absolute inset-0 opacity-90" />
        <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-center md:justify-between">
          <h2 className="display text-[2.4rem] sm:text-[3.2rem]">The table is set.</h2>
          <ButtonLink href="/home" className="px-7 py-3.5 text-base">Play Now</ButtonLink>
        </div>
      </section>
    </>
  );
}

function HeroTile({ id, name, note, wide = false, children }: { id: string; name: string; note?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={`/play/${id}`}
      className={`group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface transition-colors hover:border-brass/70 focus-visible:border-brass ${wide ? 'col-span-3' : ''}`}
    >
      {children}
      <span className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <span className="truncate text-sm font-semibold">{name}{note && <span className="ml-2 font-normal text-muted">{note}</span>}</span>
        <span aria-hidden="true" className={`text-brass transition-transform group-hover:translate-x-0.5 ${wide ? '' : 'hidden sm:inline'}`}>→</span>
      </span>
    </Link>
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

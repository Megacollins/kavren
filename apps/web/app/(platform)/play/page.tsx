import Link from 'next/link';
import type { Metadata } from 'next';
import { PLAY } from './games';

export const metadata: Metadata = { title: 'Play' };

export default function PlayHub() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Play</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.4rem]">Choose a game</h1>
      <p className="mt-4 max-w-xl text-bone-2">Play a friend on this device or a circuit opponent. Or play people online: quick match or a private room.</p>
      <a href="/online" className="mt-5 inline-flex rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink hover:bg-brass-bright">Play online</a>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {(Object.keys(PLAY) as (keyof typeof PLAY)[]).map((id) => (
          <li key={id}>
            <Link href={`/play/${id}`} className="group block rounded-[var(--radius-card)] border border-line bg-surface p-6 transition-colors hover:border-line-strong">
              <div className="flex items-center justify-between">
                <span className="display text-2xl">{PLAY[id].name}</span>
                {PLAY[id].ready ? <span className="rounded-full border border-felt-light/60 bg-felt-deep px-2.5 py-1 font-mono text-[10px] text-win">playable</span> : <span className="rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-muted">in development</span>}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-bone-2">{PLAY[id].rules}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

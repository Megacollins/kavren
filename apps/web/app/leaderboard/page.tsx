import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Leaderboard' };

export default function Leaderboard() {
  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Rankings</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.4rem]">Leaderboard</h1>
      <div className="mt-10 rounded-[var(--radius-card)] border border-line bg-surface px-6 py-16 text-center">
        <p className="font-semibold">No rated matches yet</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Rankings are built only from real rated matches. They appear here once season one begins.</p>
      </div>
    </section>
  );
}

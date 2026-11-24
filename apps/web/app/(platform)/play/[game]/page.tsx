import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ButtonLink } from '@/components/brand';
import { ChessGame } from '@/components/play/chess-game';
import { CheckersGame } from '@/components/play/checkers-game';
import { LudoGame } from '@/components/play/ludo-game';
import { PoolGame } from '@/components/play/pool/pool-game';
import { PLAY, type PlayId } from '../games';

export function generateStaticParams() {
  return Object.keys(PLAY).map((game) => ({ game }));
}

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }): Promise<Metadata> {
  const { game } = await params;
  return { title: PLAY[game as PlayId]?.name ?? 'Game' };
}

export default async function GamePage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  const g = PLAY[game as PlayId];
  if (!g) notFound();
  if (game === 'chess') return <ChessGame />;
  if (game === 'checkers') return <CheckersGame />;
  if (game === 'ludo') return <LudoGame />;
  if (game === 'pool') return <PoolGame />;
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Play</p>
      <h1 className="display mt-3 text-[2.6rem] sm:text-[3.4rem]">{g.name}</h1>
      <p className="mt-6 text-bone-2">{g.rules}</p>
      <div className="mt-10 rounded-[var(--radius-card)] border border-line bg-surface p-6">
        <p className="font-semibold">Not playable yet</p>
        <p className="mt-2 text-sm text-muted">{g.name} is in development and will open on this page. Nothing here is simulated in the meantime.</p>
      </div>
      <ButtonLink href="/home" variant="ghost" className="mt-8">Back to the lobby</ButtonLink>
    </section>
  );
}

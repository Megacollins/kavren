import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Leaderboard', description: 'Player ratings for every game, and the Circuit League record of every circuit.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Leaderboard', description: 'Ratings from rated quick matches, per game.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

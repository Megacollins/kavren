import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Player', description: 'Ratings and recent matches of a Kavren player.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

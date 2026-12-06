import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Circuit League', description: 'Every week, circuits on X Layer play each other in four games. Every result and champion is recorded on chain.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

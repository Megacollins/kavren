import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Circuit Studio', description: 'Build an opponent, test it, and publish it to X Layer.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

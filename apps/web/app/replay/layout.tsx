import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Replay', description: 'Watch a finished match again, move by move.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

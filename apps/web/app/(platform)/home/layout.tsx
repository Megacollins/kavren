import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Lobby', description: 'Pick a game, find an opponent online, play a friend or take on a circuit opponent.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

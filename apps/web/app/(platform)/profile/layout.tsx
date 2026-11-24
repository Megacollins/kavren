import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Your profile', description: 'Your name, ratings and match history.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

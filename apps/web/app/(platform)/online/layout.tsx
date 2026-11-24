import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Play online', description: 'Quick match against players worldwide, or a private room for friends.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

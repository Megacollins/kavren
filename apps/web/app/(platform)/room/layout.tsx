import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Game room', description: 'A Kavren game room.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

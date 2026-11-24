import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Tournaments', description: 'Single-elimination brackets recorded on X Layer.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

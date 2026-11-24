import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Circuit Gallery', description: 'Every circuit opponent on X Layer, with its weights, size and tapeout.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

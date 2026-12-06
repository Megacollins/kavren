import type { Metadata } from 'next';

const title = 'You’re invited to a game on Kavren';
const description = 'Tap to take your seat. It opens in your browser: no app, email or wallet.';

export const metadata: Metadata = {
  title: 'Game room',
  description,
  openGraph: { title, description, siteName: 'Kavren', type: 'website', images: ['/opengraph-image'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/opengraph-image'] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

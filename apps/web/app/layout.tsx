import type { Metadata, Viewport } from 'next';
import { Archivo, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { BackToTop } from '@/components/back-to-top';
import { AccountProvider } from '@/components/account';
import { ToastProvider } from '@/components/toast';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-face', display: 'swap' });

const TITLE = 'Kavren · Pool, Chess, Checkers and Ludo';
const SHARE = 'Play friends, people online, or opponents you can inspect and build. Free in your browser, no wallet needed.';

export const metadata: Metadata = {
  metadataBase: new URL('https://kavren-alpha.vercel.app'),
  openGraph: { title: TITLE, description: SHARE, siteName: 'Kavren', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: SHARE },
  title: { default: TITLE, template: '%s · Kavren' },
  description:
    'Play 8-ball pool, chess, checkers and Ludo against friends, players worldwide and programmable opponents. Free to play, no wallet needed.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#0b0d0c', colorScheme: 'dark' };

// The public website lives in app/(site) and the game platform in app/(platform); each group brings its own header.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        <ToastProvider>
          <AccountProvider>
            {children}
            <BackToTop />
          </AccountProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

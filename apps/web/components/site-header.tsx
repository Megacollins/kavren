'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wordmark, ButtonLink } from './brand';

// The public website only points at its own sections; accounts, rankings and the rest live in the lobby (/home).
// On phones and tablets the page is one scroll, so the header is just the logo and Play Now.
const NAV = [
  { href: '/#games', label: 'Games' },
  { href: '/#circuits', label: 'Circuits' },
  { href: '/#studio', label: 'Studio' },
  { href: '/#tournaments', label: 'Tournaments' },
  { href: '/#how', label: 'How It Works' },
  { href: '/#faq', label: 'FAQ' },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-200 ${scrolled ? 'border-b border-line bg-ink/90 backdrop-blur-md' : 'border-b border-transparent'}`}
    >
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded-md focus:bg-brass focus:px-3 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-sm text-bone-2 transition-colors hover:text-bone">
              {n.label}
            </Link>
          ))}
        </nav>
        <ButtonLink href="/home">Play Now</ButtonLink>
      </div>
    </header>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Wordmark, ButtonLink } from './brand';
import { AccountChip, Avatar, useAccount } from './account';

const NAV = [
  { href: '/#games', label: 'Games' },
  { href: '/circuits', label: 'Circuits' },
  { href: '/studio', label: 'Studio' },
  { href: '/tournaments', label: 'Tournaments' },
  { href: '/#how', label: 'How It Works' },
  { href: '/leaderboard', label: 'Leaderboard' },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-200 ${scrolled || open ? 'border-b border-line bg-ink/90 backdrop-blur-md' : 'border-b border-transparent'}`}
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
        <div className="flex items-center gap-2">
          <AccountChip />
          <span className="hidden sm:block"><ButtonLink href="/play">Play Now</ButtonLink></span>
          <button
            ref={button}
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              {open ? (
                <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              ) : (
                <path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-ink px-4 pb-10 pt-4 lg:hidden">
          <MobileAccount close={() => setOpen(false)} />
          <ul className="divide-y divide-line">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} onClick={() => setOpen(false)} className="display block py-4 text-2xl">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <ButtonLink href="/play" className="mt-8 w-full py-3.5 text-base">Play Now</ButtonLink>
        </nav>
      )}
    </header>
  );
}

function MobileAccount({ close }: { close: () => void }) {
  const { ready, user, ask } = useAccount();
  if (!ready) return null;
  if (!user)
    return (
      <div className="mb-4 rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <p className="text-sm text-bone-2">Pick a name to play online, keep ratings and enter tournaments. No email or wallet.</p>
        <button type="button" onClick={() => { close(); ask(); }} className="mt-3 w-full rounded-full border border-line-strong py-2.5 text-sm font-semibold">
          Pick a name
        </button>
      </div>
    );
  return (
    <div className="mb-4 flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3">
      <Avatar user={user} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{user.name}</p>
        <p className="text-xs text-muted">Guest on this device</p>
      </div>
      <Link href="/profile" onClick={close} className="rounded-full border border-line-strong px-3 py-1.5 text-xs font-semibold">Profile</Link>
      <Link href="/online" onClick={close} className="rounded-full bg-brass px-3 py-1.5 text-xs font-semibold text-ink">Play online</Link>
    </div>
  );
}

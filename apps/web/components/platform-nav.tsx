'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Mark } from './brand';
import { AccountChip, Avatar, useAccount } from './account';

/** Platform sections. `match` decides which tab lights up for nested routes. */
const NAV = [
  { href: '/home', label: 'Lobby', short: 'Lobby', match: ['/home', '/play', '/online', '/room'] },
  { href: '/league', label: 'League', short: 'League', match: ['/league'] },
  { href: '/circuits', label: 'Circuits', short: 'Circuits', match: ['/circuits'] },
  { href: '/studio', label: 'Studio', short: 'Studio', match: ['/studio'] },
  { href: '/tournaments', label: 'Tournaments', short: 'Compete', match: ['/tournaments'] },
  { href: '/leaderboard', label: 'Leaderboard', short: 'Ranks', match: ['/leaderboard', '/players'] },
];

const active = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(m + '/'));
/** Full-screen game tables hide the bottom tab bar so the board keeps its height. */
const isTable = (path: string) => /^\/play\/[^/]+/.test(path) || path.startsWith('/room/') || path.startsWith('/replay/');

function Icon({ name }: { name: string }) {
  const p = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      {name === 'Lobby' && <path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1z" {...p} />}
      {name === 'Circuits' && (
        <>
          <rect x="6" y="6" width="12" height="12" rx="2" {...p} />
          <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" {...p} />
        </>
      )}
      {name === 'Studio' && <path d="M4 20l4-1 10-10-3-3L5 16zM13 7l3 3" {...p} />}
      {name === 'Games' && (
        <>
          <rect x="4" y="4" width="7" height="7" rx="1.5" {...p} />
          <rect x="13" y="4" width="7" height="7" rx="1.5" {...p} />
          <rect x="4" y="13" width="7" height="7" rx="1.5" {...p} />
          <circle cx="16.5" cy="16.5" r="3.5" {...p} />
        </>
      )}
      {name === 'Online' && (
        <>
          <circle cx="9" cy="9" r="3" {...p} />
          <circle cx="17" cy="10" r="2.4" {...p} />
          <path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 15c2.6-.4 4.8.9 5.5 3.5" {...p} />
        </>
      )}
      {name === 'League' && <path d="M8 4h8v4a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 3M16 6h3a3 3 0 0 1-3 3M12 12v4M9 20h6" {...p} />}
      {name === 'More' && (
        <>
          <circle cx="6" cy="12" r="1.4" fill="currentColor" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
          <circle cx="18" cy="12" r="1.4" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

export function PlatformHeader() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/95 backdrop-blur-md">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded-md focus:bg-brass focus:px-3 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Kavren home page">
          <Mark />
          <span className="display text-[1.15rem] tracking-[0.06em]">KAVREN</span>
          <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">Play</span>
        </Link>
        <nav aria-label="Platform" className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => {
            const on = active(path, n.match);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? 'page' : undefined}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${on ? 'bg-raised text-bone' : 'text-bone-2 hover:text-bone'}`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <AccountChip />
      </div>
    </header>
  );
}

/** Bottom tab bar on phones and tablets: the main sections plus a sheet for the rest. */
export function PlatformTabs() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const { ready, user, ask } = useAccount();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        more.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (isTable(path)) return null;
  const tabs = NAV.slice(0, 4);
  const rest = NAV.slice(4);
  const moreOn = rest.some((n) => active(path, n.match)) || path === '/profile';
  const tab = (on: boolean) => `flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? 'text-brass' : 'text-bone-2'}`;

  return (
    <div className="lg:hidden [@media(orientation:landscape)_and_(max-height:500px)]:hidden">
      {/* Keeps page content clear of the fixed bar. */}
      <div aria-hidden="true" className="h-16" />
      {open && (
        <div className="fixed inset-0 z-40 bg-ink/60" onClick={() => setOpen(false)}>
          <nav
            id="platform-more"
            aria-label="More"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] rounded-t-2xl border-t border-line bg-surface px-4 pb-4 pt-3"
          >
            {ready &&
              (user ? (
                <Link href="/profile" className="mb-2 flex items-center gap-3 rounded-xl border border-line p-3">
                  <Avatar user={user} size={32} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{user.name}</span>
                  <span className="text-xs text-brass">Profile →</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    ask();
                  }}
                  className="mb-2 w-full rounded-xl border border-line-strong p-3 text-left text-sm font-semibold"
                >
                  Pick a name to play online →
                </button>
              ))}
            <ul className="grid grid-cols-2 gap-2">
              {rest.map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active(path, n.match) ? 'page' : undefined}
                    className={`block rounded-xl border px-4 py-3 text-sm font-semibold ${active(path, n.match) ? 'border-brass text-brass' : 'border-line text-bone'}`}
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/" className="block rounded-xl border border-line px-4 py-3 text-sm text-bone-2">Kavren website</Link>
              </li>
            </ul>
          </nav>
        </div>
      )}
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-xl items-stretch">
          {tabs.map((n) => {
            const on = active(path, n.match);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={tab(on)}>
                <Icon name={n.short} />
                {n.short}
              </Link>
            );
          })}
          <button ref={more} type="button" aria-expanded={open} aria-controls="platform-more" onClick={() => setOpen((o) => !o)} className={tab(open || moreOn)}>
            <Icon name="More" />
            More
          </button>
        </div>
      </nav>
    </div>
  );
}

export function PlatformFooter() {
  const path = usePathname();
  if (isTable(path)) return null;
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-muted sm:px-6">
        <p>No real-money wagering. Circuit opponents run on TapeOut on X Layer.</p>
        <p className="flex gap-4">
          <Link href="/" className="hover:text-bone">Website</Link>
          <Link href="/privacy" className="hover:text-bone">Privacy</Link>
          <Link href="/terms" className="hover:text-bone">Terms</Link>
        </p>
      </div>
    </footer>
  );
}

import Link from 'next/link';
import { Wordmark } from './brand';
import { KAVREN_PROCESSOR } from '@kavren/circuits/deployment';
import { CONTACT_EMAIL, SOCIALS, X_HANDLE } from '@/lib/contact';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer/address/';

const COLS = [
  {
    title: 'Games',
    links: [
      { href: '/play/pool', label: '8-Ball Pool' },
      { href: '/play/chess', label: 'Chess' },
      { href: '/play/checkers', label: 'Checkers' },
      { href: '/play/ludo', label: 'Ludo' },
    ],
  },
  {
    title: 'Platform',
    links: [
      { href: '/home', label: 'Game Lobby' },
      { href: '/#circuits', label: 'Circuit Opponents' },
      { href: '/#tournaments', label: 'Tournaments' },
      { href: '/#how', label: 'How It Works' },
      { href: '/#faq', label: 'FAQ' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/terms', label: 'Terms of Service' },
    ],
  },
];

const CONTACT = [
  ...(X_HANDLE ? [{ label: `X: @${X_HANDLE}`, href: `https://x.com/${X_HANDLE}` }] : []),
  ...(CONTACT_EMAIL ? [{ label: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}` }] : []),
  ...SOCIALS,
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-ink-2">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            Pool, chess, checkers and Ludo against friends, players worldwide, and opponents you can program.
          </p>
        </div>
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h3 className="eyebrow">{c.title}</h3>
            <ul className="mt-4 space-y-2.5">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-bone-2 hover:text-bone">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <section id="contact" aria-label="Contact" className="min-w-0">
          <h3 className="eyebrow">Contact</h3>
          <ul className="mt-4 space-y-2.5">
            {CONTACT.map((l) => (
              <li key={l.href}>
                <a href={l.href} {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="break-words text-sm text-bone-2 hover:text-bone">{l.label}</a>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Kavren. No real-money wagering.</p>
          <p>
            Circuit opponents run on{' '}
            <a className="underline decoration-line-strong underline-offset-4 hover:text-bone" href="https://github.com/TapeOutProtocol" target="_blank" rel="noopener noreferrer">TapeOut</a>
            {' '}on{' '}
            <a className="underline decoration-line-strong underline-offset-4 hover:text-bone" href="https://web3.okx.com/xlayer" target="_blank" rel="noopener noreferrer">X Layer</a>
            {' · '}
            <a className="font-mono underline decoration-line-strong underline-offset-4 hover:text-bone" href={EXPLORER + KAVREN_PROCESSOR.circuits} target="_blank" rel="noopener noreferrer">
              processor {KAVREN_PROCESSOR.circuits.slice(0, 6)}…{KAVREN_PROCESSOR.circuits.slice(-4)}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

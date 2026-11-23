import Link from 'next/link';

/** The Kavren mark: a felt square whose K ends in a struck ball. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--color-felt)" />
      <rect x="8" y="7" width="4.2" height="18" rx="1" fill="var(--color-bone)" />
      <path d="M12.2 16.6 L21.6 25 h-5.6 l-6.4 -5.8z" fill="var(--color-bone)" />
      <path d="M12.2 15.4 L17.4 10.2" stroke="var(--color-bone)" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="22.6" cy="8.8" r="3.2" fill="var(--color-brass)" />
    </svg>
  );
}

export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5" aria-label="Kavren home">
      <Mark />
      <span className="display text-[1.15rem] tracking-[0.06em]">KAVREN</span>
    </Link>
  );
}

export function ButtonLink({ href, children, variant = 'primary', className = '' }: { href: string; children: React.ReactNode; variant?: 'primary' | 'ghost'; className?: string }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors duration-150';
  const look =
    variant === 'primary'
      ? 'bg-brass text-ink hover:bg-brass-bright'
      : 'border border-line-strong text-bone hover:border-bone-2';
  return (
    <Link href={href} className={`${base} ${look} ${className}`}>
      {children}
    </Link>
  );
}

export function SectionHead({ eyebrow, title, children, id }: { eyebrow: string; title: React.ReactNode; children?: React.ReactNode; id?: string }) {
  return (
    <header className="max-w-2xl">
      <p className="eyebrow" id={id}>{eyebrow}</p>
      <h2 className="display mt-3 text-[2rem] sm:text-[2.6rem]">{title}</h2>
      {children && <p className="mt-4 text-base leading-relaxed text-bone-2">{children}</p>}
    </header>
  );
}

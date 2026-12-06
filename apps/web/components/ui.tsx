// Kavren's shared interface pieces. Pages compose these instead of restyling buttons, panels and
// states by hand, so every screen speaks the same visual language.

import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-brass text-ink hover:bg-brass-bright',
  secondary: 'border border-line-strong text-bone hover:border-bone-2',
  ghost: 'text-bone-2 hover:text-bone hover:bg-raised',
  danger: 'border border-ember/60 text-bone hover:bg-ember/15',
};
const SIZE: Record<Size, string> = {
  sm: 'px-3.5 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-base',
};
const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass';

export function buttonClass(variant: Variant = 'secondary', size: Size = 'md', extra = '') {
  return `${base} ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

export function Button({ variant = 'secondary', size = 'md', className = '', busy = false, children, ...rest }: ComponentProps<'button'> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button type="button" aria-busy={busy || undefined} className={buttonClass(variant, size, className)} {...rest}>
      {busy && <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = 'secondary', size = 'md', className = '', children }: { href: string; variant?: Variant; size?: Size; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/** The standard surface: rounded, bordered, padded. `title` renders the small eyebrow heading. */
export function Panel({ title, action, children, className = '', as: Tag = 'section', label }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; as?: 'section' | 'div'; label?: string }) {
  return (
    <Tag aria-label={label} className={`rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <p className="eyebrow">{title}</p>}
          {action}
        </div>
      )}
      {children}
    </Tag>
  );
}

type Tone = 'neutral' | 'live' | 'info' | 'warn' | 'error';
const PILL: Record<Tone, string> = {
  neutral: 'border border-line text-muted',
  live: 'border border-felt-light/60 bg-felt-deep text-win',
  info: 'border border-line-strong text-bone-2',
  warn: 'border border-brass/50 bg-brass/10 text-brass',
  error: 'border border-ember/50 bg-ember/10 text-ember',
};

/** Small status label, e.g. "Entries open", "X Layer #5", "not yet published". */
export function Pill({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[10px] leading-none ${PILL[tone]} ${className}`}>{children}</span>;
}

export function Skeleton({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div className={`space-y-3 ${className}`} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-raised" style={{ width: `${85 - i * 15}%` }} />
      ))}
    </div>
  );
}

/** Loading placeholder with an accessible label. */
export function Loading({ label = 'Loading', lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div role="status" aria-live="polite" className="py-2">
      <Skeleton lines={lines} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember/40 bg-ember/10 px-4 py-3 text-sm">
      <span>{children}</span>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

'use client';

// Live totals from the game server. Hidden until real numbers arrive, and when there is nothing to count.

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function StatsStrip() {
  const [s, setS] = useState<{ matches: number; circuits: number; txs: number } | null>(null);
  useEffect(() => {
    api<{ matches: number; circuits: number; txs: number }>('/api/stats').then(setS).catch(() => {});
  }, []);
  const items = s ? ([['Games played', s.matches], ['Circuits published', s.circuits], ['X Layer transactions', s.txs]] as const).filter(([, n]) => n > 0) : [];
  if (!s?.matches || !items.length) return null;
  return (
    <section aria-label="Kavren in numbers" className="border-t border-line bg-ink">
      <dl className="mx-auto grid max-w-6xl grid-cols-3 gap-4 px-4 py-8 sm:px-6">
        {items.map(([k, n]) => (
          <div key={k}><dd className="display text-2xl sm:text-4xl">{n.toLocaleString('en')}</dd><dt className="mt-1 text-xs text-muted sm:text-sm">{k}</dt></div>
        ))}
      </dl>
    </section>
  );
}

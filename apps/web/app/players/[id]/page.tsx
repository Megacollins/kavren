'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar, useAccount } from '@/components/account';
import { api } from '@/lib/api';
import { Matches, Ratings, type Profile } from '@/components/profile-parts';
import { EmptyState, ErrorState, LinkButton, Loading } from '@/components/ui';

export default function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAccount();
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState<'' | 'missing' | 'down'>('');

  const load = useCallback(() => {
    setErr('');
    api<Profile>(`/api/users/${encodeURIComponent(id)}`)
      .then(setP)
      .catch((e) => setErr(e.status === 404 ? 'missing' : 'down'));
  }, [id]);
  useEffect(load, [load]);

  if (err === 'missing')
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="sr-only">No such player</h1>
        <div className="rounded-[var(--radius-card)] border border-line bg-surface">
          <EmptyState title="No such player" action={<LinkButton href="/leaderboard" variant="primary">See the leaderboard</LinkButton>}>
            This profile does not exist, or the link is incomplete.
          </EmptyState>
        </div>
      </section>
    );

  const games = p ? p.ratings.reduce((n, r) => n + r.games, 0) : 0;
  const wins = p ? p.ratings.reduce((n, r) => n + r.wins, 0) : 0;
  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      {err === 'down' && <ErrorState onRetry={load}>Could not reach the game server.</ErrorState>}
      {!err && !p && <Loading label="Loading profile" lines={4} />}
      {p && (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar user={p.user} size={64} />
            <div className="min-w-0">
              <p className="eyebrow">Player</p>
              <h1 className="display mt-1 truncate text-[2.4rem]">{p.user.name}</h1>
              <p className="text-xs text-muted">Playing since {new Date(p.user.created_at).toLocaleDateString()} · {games} rated {games === 1 ? 'game' : 'games'}{games ? `, ${wins} won` : ''}</p>
            </div>
            {user?.id === p.user.id && <Link href="/profile" className="ml-auto text-sm text-brass hover:text-brass-bright">Edit your profile →</Link>}
          </div>
          <div className="mt-10">
            <Ratings rows={p.ratings} empty="No rated games yet." />
          </div>
          <div className="mt-6">
            <Matches rows={p.matches} me={p.user.id} empty="No online matches yet." />
          </div>
        </>
      )}
    </section>
  );
}

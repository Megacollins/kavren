'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar, AVATAR, useAccount } from '@/components/account';
import { api } from '@/lib/api';
import { ButtonLink } from '@/components/brand';
import { Matches, Ratings, type Profile } from '@/components/profile-parts';

export default function ProfilePage() {
  const { ready, user, token, ask, update, signOut } = useAccount();
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<Profile>('/api/me', { token })
      .then((x) => {
        setP(x);
        setName(x.user.name);
      })
      .catch((e) => setErr(e.status === 401 ? 'This device’s session is no longer valid.' : 'Could not reach the game server.'));
  }, [token]);

  if (!ready) return null;
  if (!user)
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <p className="eyebrow">Profile</p>
        <h1 className="display mt-3 text-[2.4rem]">Not signed in</h1>
        <p className="mt-4 text-bone-2">Pick a name to get a profile, ratings and match history. It takes a second and needs no email.</p>
        <button type="button" onClick={ask} className="mt-6 rounded-full bg-brass px-5 py-2.5 text-sm font-semibold text-ink">Pick a name</button>
      </section>
    );

  async function save(avatar?: string) {
    setSaving(true);
    try {
      const x = await api<Profile>('/api/me', { method: 'PATCH', token: token!, body: JSON.stringify({ name, avatar }) });
      setP(x);
      update({ id: x.user.id, name: x.user.name, avatar: x.user.avatar });
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const me = p?.user ?? { ...user, created_at: '' };
  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar user={me} size={64} />
        <div>
          <p className="eyebrow">Profile</p>
          <h1 className="display mt-1 text-[2.4rem]">{me.name}</h1>
          <p className="text-xs text-muted">Guest on this device{me.created_at ? ` · since ${new Date(me.created_at).toLocaleDateString()}` : ''}</p>
        </div>
      </div>
      {err && <p role="alert" className="mt-6 rounded-lg border border-ember/40 bg-ember/10 px-4 py-3 text-sm">{err}</p>}

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <form className="rounded-[var(--radius-card)] border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <p className="eyebrow">Name and colour</p>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} aria-label="Display name" className="mt-3 w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-bone focus:border-brass" />
          <div className="mt-4 flex gap-2" role="group" aria-label="Avatar colour">
            {Object.entries(AVATAR).map(([k, c]) => (
              <button key={k} type="button" aria-label={k} aria-pressed={me.avatar === k} onClick={() => save(k)} className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-surface ${me.avatar === k ? 'ring-2 ring-bone' : ''}`} style={{ background: c }} />
            ))}
          </div>
          <div className="mt-5 flex gap-2">
            <button disabled={saving} className="rounded-full bg-brass px-4 py-2 text-sm font-semibold text-ink disabled:opacity-40">Save name</button>
            <button type="button" onClick={signOut} className="rounded-full border border-line-strong px-4 py-2 text-sm">Sign out</button>
          </div>
          <p className="mt-3 text-xs text-muted">A guest profile lives only on this device. If you sign out, it cannot be recovered.</p>
        </form>

        <Ratings rows={p?.ratings} empty="No rated games yet. Quick match games are rated." />
      </div>

      <div className="mt-6">
        <Matches rows={p?.matches} me={me.id} empty={<>No online matches yet. <Link href="/home#online" className="text-brass hover:text-brass-bright">Play online →</Link></>} />
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink href="/home#online">Play online</ButtonLink>
        <ButtonLink href={`/players/${me.id}`} variant="ghost">See your public profile</ButtonLink>
      </div>
    </section>
  );
}

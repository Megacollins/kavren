import Link from 'next/link';
import { gameTitle } from '@/lib/rulesets';

export const GAME_NAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };

export interface MatchRow { id: string; game: string; config?: { ruleset?: string }; rated: boolean; players: { userId: string; name: string; seat: number }[]; winners: number[]; reason: string; ended_at: string }
export interface RatingRow { game: string; rating: number; games: number; wins: number; losses: number; draws: number }
export interface Profile {
  user: { id: string; name: string; avatar: string; created_at: string };
  ratings: RatingRow[];
  matches: MatchRow[];
}

export function Ratings({ rows, empty }: { rows: RatingRow[] | undefined; empty: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <p className="eyebrow">Ratings</p>
      {rows && rows.length === 0 && <p className="mt-3 text-sm text-muted">{empty}</p>}
      <ul className="mt-3 divide-y divide-line">
        {rows?.map((r) => (
          <li key={r.game} className="flex items-baseline justify-between gap-3 py-2.5">
            <span>{gameTitle(r.game)}</span>
            <span className="font-mono text-sm"><span className="text-bone">{r.rating}</span> <span className="text-muted">· {r.wins}W {r.losses}L {r.draws}D</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Match history from one player's point of view, with links to opponents and replays. */
export function Matches({ rows, me, empty }: { rows: MatchRow[] | undefined; me: string; empty: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <p className="eyebrow">Recent matches</p>
      {rows && rows.length === 0 && <div className="mt-3 text-sm text-muted">{empty}</div>}
      <ul className="mt-3 divide-y divide-line">
        {rows?.map((m) => {
          const mine = m.players.find((x) => x.userId === me);
          const res = m.winners.length === 0 ? 'Draw' : mine && m.winners.includes(mine.seat) ? 'Won' : 'Lost';
          const opps = m.players.filter((x) => x.userId !== me);
          return (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
              <span className="min-w-0">
                <span className={`font-semibold ${res === 'Won' ? 'text-win' : res === 'Lost' ? 'text-ember' : 'text-bone-2'}`}>{res}</span>{' '}
                {gameTitle(m.game, m.config ?? {})} vs{' '}
                {opps.length ? opps.map((o, i) => (
                  <span key={o.userId}>{i > 0 && ', '}<Link href={`/players/${o.userId}`} className="underline decoration-line-strong underline-offset-4 hover:text-brass">{o.name}</Link></span>
                )) : '—'}
                <span className="text-muted"> · {m.reason}{m.rated ? ' · rated' : ''}</span>
              </span>
              <span className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-muted">{new Date(m.ended_at).toLocaleDateString()}</span>
                <Link href={`/replay/${m.id}`} className="text-xs font-semibold text-brass hover:text-brass-bright">Replay →</Link>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

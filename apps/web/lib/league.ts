'use client';

import { useEffect, useRef } from 'react';
import type { Personality } from '@kavren/circuits';
import { api } from './api';

export const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
export const GAME_LABEL: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export interface LeagueMatchRow {
  id: string; a: number; b: number; leg: number; circuits: [number, number]; status: 'pending' | 'playing' | 'done';
  winners: number[] | null; reason: string | null; outcome: number | null; replay_hash: string | null; error: string | null;
  played_at: string | null; decisions: number | null; moves: number | null;
}
export interface LeagueRow {
  id: number; game: string; season: number; entries_close: string; status: 'open' | 'running' | 'finished' | 'cancelled'; champion: number | null;
  seed: string | null; seed_commit: string;
  tx: { create: string | null; start: string | null; record: string | null; finish: string | null };
  entries: { circuit: number; idx: number; owner: string; house: boolean; tx: string; name: string; author: string | null }[];
  standings: { circuit: number; idx: number; name: string; played: number; wins: number; draws: number; losses: number; points: number }[];
  matches: LeagueMatchRow[];
}
export interface CircuitStat {
  id: number; name: string; game: string; house: boolean; author: string | null; owner: string | null; tx: string | null; plays: number;
  league: { played: number; wins: number; draws: number; losses: number; titles: number };
}

export const leagueStatus = (l: Pick<LeagueRow, 'status' | 'entries_close'>) =>
  l.status === 'open' ? (Date.parse(l.entries_close) > Date.now() ? 'Entries open' : 'Starting') : l.status === 'running' ? 'Playing now' : l.status === 'finished' ? 'Finished' : 'Cancelled';

/** The opponent key the game pages understand for a circuit id. */
export const playHref = (game: string, circuit: number, house: boolean) => `/play/${game}?opponent=${house ? `id:${circuit}` : `community:${circuit}`}`;

/** Reports one finished browser game against a published circuit, so it counts as a play. */
export function useReportPlay(p: Personality | null, result: 'win' | 'loss' | 'draw' | null, game: string) {
  const sent = useRef('');
  const id = p?.onchain ? Number(p.onchain.id) : null;
  useEffect(() => {
    if (!result || id === null || !game || sent.current === game) return;
    sent.current = game;
    api(`/api/circuits/${id}/plays`, { method: 'POST', body: JSON.stringify({ result }) }).catch(() => {});
  }, [result, id, game]);
}

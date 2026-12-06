'use client';

import { useEffect, useState } from 'react';
import { makePersonality, KAVREN_PROCESSOR, PERSONALITIES, type Personality } from '@kavren/circuits';
import type { GameId } from '@kavren/engine';
import { api } from '@/lib/api';

export interface CommunityRow { id: number; game: GameId; name: string; weights: number[]; gates: number; author_address: string; author_name: string | null; tx: string | null; created_at: string }

/** Community circuits for a game, as personalities scored on X Layer by their own circuit. */
export function useCommunity(game: GameId): Personality[] {
  const [list, setList] = useState<Personality[]>([]);
  useEffect(() => {
    api<CommunityRow[]>(`/api/circuits?game=${game}`)
      .then((rows) =>
        setList(
          rows.map((r) => {
            const p = makePersonality(game, r.name, r.weights, { circuits: KAVREN_PROCESSOR.circuits, id: BigInt(r.id), tx: r.tx ?? '' });
            return { ...p, key: `community:${r.id}`, blurb: `Made in Circuit Studio${r.author_name ? ` by ${r.author_name}` : ''}.` };
          }),
        ),
      )
      .catch(() => setList([]));
  }, [game]);
  return list;
}

/** `?opponent=community:12` selects a player-made circuit once it is loaded; `?opponent=id:9` a Kavren one. */
export function requestedOpponent(): string | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('opponent');
  const id = /^id:(\d+)$/.exec(q ?? '')?.[1];
  return id ? PERSONALITIES.find((p) => p.onchain?.id === BigInt(id))?.key ?? null : q;
}

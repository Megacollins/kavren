'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  LIVE_RULESETS, NAIJA_RATED, checkersMoves, draughtsMoves, defaultRuleset, encodeCheckersMove, encodeDraughts, parseRatingKey, rulesetOf, rulesetsOf, sqName, sqIndex, squareNo, cellOf,
  type CheckersMove, type CheckersState, type DraughtsState, type NaijaRules, type Ruleset,
} from '@kavren/engine';

const GAME: Record<string, string> = { pool: '8-Ball Pool', chess: 'Chess', checkers: 'Checkers', ludo: 'Ludo' };
const ALL = process.env.NEXT_PUBLIC_RULESETS_ALL === '1'; // local work on rulesets that are not open yet

/** Rulesets a player can choose for a game; empty when there is nothing to choose. */
export function openRulesets(game: string): Ruleset[] {
  const list = rulesetsOf(game).filter((r) => ALL || LIVE_RULESETS.includes(r.id));
  return list.length > 1 ? list : [];
}

/** "Ludo", or "Naija Ludo" for a regional ruleset. Accepts a game with its config, or a rating key. */
export function gameTitle(game: string, config?: { ruleset?: string } | null): string {
  const key = parseRatingKey(game);
  const r = config ? rulesetOf(game, config) : key.ruleset;
  const base = GAME[key.game] ?? key.game;
  if (!r || r.id === defaultRuleset(key.game)) return base;
  return r.id === 'international' ? 'International Draughts' : `${r.name} ${base}`;
}
export const rulesetLabel = (r: Ruleset) => (r.region ? `${r.name} · ${r.region}` : r.name);

/** The ruleset in use for a game: `?rules=` in the link, else the player's last choice, else the default. */
export function useRuleset(game: string): [string | undefined, (id: string) => void, boolean] {
  const [id, setId] = useState<string | undefined>(defaultRuleset(game) ?? undefined);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ok = (x: string | null) => (x && openRulesets(game).some((r) => r.id === x) ? x : null);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(`kavren-rules-${game}`);
    } catch { /* storage blocked: use the default */ }
    setId(ok(new URLSearchParams(window.location.search).get('rules')) ?? ok(saved) ?? defaultRuleset(game) ?? undefined);
    setReady(true);
  }, [game]);
  const choose = useCallback((x: string) => {
    setId(x);
    try {
      localStorage.setItem(`kavren-rules-${game}`, x);
    } catch { /* not remembered, still used now */ }
  }, [game]);
  return [id, choose, ready];
}

/** House rules in words, for rooms and invites. */
export function houseRules(r: NaijaRules): string[] {
  return [
    r.extraRoll === 'none' ? 'no extra rolls for sixes' : r.extraRoll === 'six' ? 'any 6 rolls again' : 'double 6 rolls again',
    r.extraOnCapture ? 'a capture rolls again' : 'no extra roll for captures',
    r.safeSquares ? 'safe squares on' : 'no safe squares',
  ];
}
export { NAIJA_RATED };

/** What the checkers board needs to know about either ruleset. */
export function boardRules(s: CheckersState | DraughtsState) {
  return 'ruleset' in s
    ? { size: 10, side: ['White', 'Black'], moves: () => draughtsMoves(s), encode: (m: CheckersMove) => encodeDraughts(m), square: (i: number) => String(squareNo(i)) }
    : { size: 8, side: ['Red', 'White'], moves: () => checkersMoves(s), encode: (m: CheckersMove) => encodeCheckersMove(m), square: sqName };
}
/** Board cells of a recorded move: "c3xe5" or "32-28". */
export const movePath = (a: string | null | undefined): number[] =>
  !a ? [] : a.split(/[-x]/).map((n) => (/^\d+$/.test(n) ? cellOf(Number(n)) : sqIndex(n)));

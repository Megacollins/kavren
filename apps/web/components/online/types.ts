export interface Snapshot {
  code: string;
  matchId: string;
  game: 'pool' | 'chess' | 'checkers' | 'ludo';
  config: any;
  rated: boolean;
  status: 'lobby' | 'playing' | 'over';
  host: string;
  seats: ({ id: string; name: string; avatar: string; connected: boolean } | null)[];
  state: any;
  toAct: number | null;
  seatLabels: string[];
  seq: number;
  lastAction: string | null;
  clock: { kind: 'game' | 'turn'; ms: number[]; at: number };
  seedHash: string;
  seed: string | null;
  result: { winners: number[]; reason: string; ratingDelta?: Record<string, number> | null } | null;
  tournament: { tournamentId: number; round: number; index: number } | null;
}

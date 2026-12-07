export const PLAY = {
  pool: { ready: true, name: '8-Ball Pool', rules: 'Standard 8-ball: pocket your group (solids or stripes), then the 8. Scratching or pocketing the 8 early loses.' },
  chess: { ready: true, name: 'Chess', rules: 'Standard FIDE rules with clocks. Checkmate wins; stalemate, repetition, the fifty-move rule and insufficient material draw.' },
  checkers: { ready: true, name: 'Checkers', rules: 'English draughts on 8×8, or International draughts on 10×10. Captures are mandatory, multi-jumps continue, and a man reaching the far row becomes a king.' },
  ludo: { ready: true, name: 'Ludo', rules: 'Classic with one die, or Naija with two. Roll a six to leave the yard, race your four tokens round the board and home. Landing on an opponent sends it back.' },
} as const;
export type PlayId = keyof typeof PLAY;

// Kavren's own chess piece set: flat silhouettes drawn for this project (no third-party art).
// viewBox 0 0 100 100; every piece shares the same plinth so the set reads as one family.

type Kind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

const PLINTH = 'M24 80 h52 a3 3 0 0 1 3 3 v4 a3 3 0 0 1 -3 3 h-52 a3 3 0 0 1 -3 -3 v-4 a3 3 0 0 1 3 -3z';

const BODY: Record<Kind, string> = {
  p: 'M50 20 a12 12 0 1 1 -0.01 0z M42 46 h16 l2 4 q-6 2 -6 8 q2 12 8 22 h-24 q6 -10 8 -22 q0 -6 -6 -8z',
  r: 'M30 22 h8 v7 h7 v-7 h10 v7 h7 v-7 h8 v16 l-6 6 v28 l4 8 h-40 l4 -8 v-28 l-6 -6z',
  n: 'M34 80 c0 -14 4 -22 12 -30 c-8 2 -14 0 -17 -4 c-2 -3 -1 -6 1 -8 l14 -14 c2 -6 7 -9 12 -8 l3 -6 l4 7 c10 6 14 18 13 32 c-1 12 -4 22 -4 31z',
  b: 'M50 10 a5 5 0 1 1 -0.01 0z M50 19 c8 6 15 16 15 26 c0 8 -5 13 -11 15 q4 8 8 20 h-24 q4 -12 8 -20 c-6 -2 -11 -7 -11 -15 c0 -10 7 -20 15 -26z',
  q: 'M27 26 a4 4 0 1 1 -0.01 0z M39 20 a4 4 0 1 1 -0.01 0z M50 17 a4 4 0 1 1 -0.01 0z M61 20 a4 4 0 1 1 -0.01 0z M73 26 a4 4 0 1 1 -0.01 0z M27 30 l9 24 l3 -28 l11 25 l11 -25 l3 28 l9 -24 l-5 32 h-36z M33 62 h34 l3 18 h-40z',
  k: 'M47 8 h6 v7 h7 v6 h-7 v7 h-6 v-7 h-7 v-6 h7z M36 32 h28 c5 4 6 10 1 16 c3 8 5 20 6 32 h-42 c1 -12 3 -24 6 -32 c-5 -6 -4 -12 1 -16z',
};

const DETAIL: Partial<Record<Kind, string>> = {
  b: 'M47 32 l8 8',
  n: 'M57 26 a2.5 2.5 0 1 1 -0.01 0z',
  r: 'M34 44 h32',
  q: 'M33 62 h34',
  k: 'M38 48 h24',
};

export function Piece({ code, size = '100%' }: { code: string; size?: string | number }) {
  const white = code === code.toUpperCase();
  const kind = code.toLowerCase() as Kind;
  const fill = white ? 'var(--color-bone)' : '#121513';
  const stroke = white ? '#0b0d0c' : '#c9c3b6';
  return (
    <svg viewBox="9 8 82 82" width={size} height={size} aria-hidden="true" style={{ display: 'block', filter: 'drop-shadow(0 2px 1.5px rgb(0 0 0 / .35))' }}>
      <path d={BODY[kind]} fill={fill} stroke={stroke} strokeWidth={white ? 2.5 : 2} strokeLinejoin="round" fillRule="nonzero" />
      <path d={PLINTH} fill={fill} stroke={stroke} strokeWidth={white ? 2.5 : 2} />
      {DETAIL[kind] && (
        <path d={DETAIL[kind]} fill={kind === 'n' ? stroke : 'none'} stroke={stroke} strokeWidth={2} strokeLinecap="round" />
      )}
    </svg>
  );
}

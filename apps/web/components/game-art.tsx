// Accurate, hand-built SVG views of each game (real start positions and layouts, no stock imagery).

export const BALL: Record<number, string> = {
  1: '#e9b929', 2: '#2f5fb3', 3: '#c8372d', 4: '#5b3a8c', 5: '#e27a2b', 6: '#2c7a4b', 7: '#7a2630', 8: '#141414',
};

function Ball({ n, x, y, r = 2.6 }: { n: number; x: number; y: number; r?: number }) {
  const base = n > 8 ? BALL[n - 8] : BALL[n];
  const stripe = n > 8;
  return (
    <g>
      {stripe && (
        <clipPath id={`ball-${n}`}>
          <circle cx={x} cy={y} r={r} />
        </clipPath>
      )}
      <circle cx={x} cy={y} r={r} fill={stripe ? '#f1ece0' : base} />
      {stripe && <rect x={x - r} y={y - r * 0.55} width={r * 2} height={r * 1.1} fill={base} clipPath={`url(#ball-${n})`} />}
      <circle cx={x} cy={y} r={r * 0.42} fill="#f1ece0" opacity={0.95} />
      <circle cx={x - r * 0.35} cy={y - r * 0.4} r={r * 0.28} fill="#fff" opacity="0.35" />
    </g>
  );
}

/** 8-ball: top-down table with a legal rack (8 in the centre, one solid and one stripe in the back corners). */
export function PoolTableArt({ className }: { className?: string }) {
  const rack = [
    [1],
    [9, 2],
    [10, 8, 3],
    [4, 11, 12, 5],
    [13, 6, 14, 7, 15],
  ];
  const d = 4.6; // ball spacing
  const apexX = 128;
  const cy = 50;
  return (
    <svg viewBox="0 0 200 100" className={className} role="img" aria-label="8-ball pool table, racked">
      <defs>
        <radialGradient id="felt" cx="50%" cy="45%" r="70%">
          <stop offset="0" stopColor="#2b7a5c" />
          <stop offset="1" stopColor="#174d39" />
        </radialGradient>
        <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a2d1c" />
          <stop offset="1" stopColor="#2a180e" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="196" height="96" rx="9" fill="url(#rail)" />
      <rect x="11" y="11" width="178" height="78" rx="3" fill="url(#felt)" />
      {[ [12, 12], [100, 10.5], [188, 12], [12, 88], [100, 89.5], [188, 88] ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4.2" fill="#070807" />
      ))}
      {[40, 70, 130, 160].map((x) => (
        <g key={x}><circle cx={x} cy="6.5" r="0.9" fill="#d9cfbd" /><circle cx={x} cy="93.5" r="0.9" fill="#d9cfbd" /></g>
      ))}
      <line x1="55.5" y1="11" x2="55.5" y2="89" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="0.4" />
      <circle cx="144.5" cy="50" r="0.7" fill="#ffffff" fillOpacity="0.35" />
      {rack.map((row, i) =>
        row.map((n, j) => <Ball key={n} n={n} x={apexX + i * d * 0.866} y={cy + (j - (row.length - 1) / 2) * d} />),
      )}
      <circle cx="48" cy="50" r="2.6" fill="#f4f0e6" />
      <circle cx="47.1" cy="49" r="0.75" fill="#fff" opacity=".6" />
      <line x1="44" y1="50.6" x2="2" y2="58" stroke="#c7a373" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="44" y1="50.6" x2="40" y2="51.3" stroke="#e9e3d6" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="48" y1="50" x2="124" y2="50" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
    </svg>
  );
}

/** Checkers (English draughts): 8x8, twelve men each on the dark squares. */
export function CheckersArt({ className }: { className?: string }) {
  const cells = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const dark = (r + c) % 2 === 1;
      cells.push(<rect key={`s${r}${c}`} x={c * 10} y={r * 10} width="10" height="10" fill={dark ? '#2f5d4a' : '#d9cfbd'} />);
      if (dark && (r < 3 || r > 4)) {
        const light = r > 4;
        cells.push(
          <g key={`p${r}${c}`}>
            <circle cx={c * 10 + 5} cy={r * 10 + 5.4} r="3.9" fill={light ? '#b9b2a3' : '#050605'} />
            <circle cx={c * 10 + 5} cy={r * 10 + 5} r="3.9" fill={light ? '#ece7dc' : '#1b1f1c'} />
            <circle cx={c * 10 + 5} cy={r * 10 + 5} r="2.6" fill="none" stroke={light ? '#c9c3b6' : '#3a423c'} strokeWidth="0.5" />
          </g>,
        );
      }
    }
  return (
    <svg viewBox="0 0 80 80" className={className} role="img" aria-label="Checkers board in the starting position">
      {cells}
    </svg>
  );
}

const LUDO = { red: '#c8452f', green: '#2b7a5c', yellow: '#d4a24c', blue: '#3b6bb0' } as const;

/** Ludo: 15x15 cross board, four yards with four tokens each, coloured home columns. */
export function LudoArt({ className }: { className?: string }) {
  const s = 6;
  const yards: [keyof typeof LUDO, number, number][] = [['red', 0, 0], ['green', 9, 0], ['yellow', 9, 9], ['blue', 0, 9]];
  const track = [];
  for (let r = 0; r < 15; r++)
    for (let c = 0; c < 15; c++) {
      const inCross = (r >= 6 && r <= 8) || (c >= 6 && c <= 8);
      const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
      if (!inCross || inCenter) continue;
      let fill = '#ece7dc';
      if (r === 7 && c >= 1 && c <= 5) fill = LUDO.red;
      if (c === 7 && r >= 1 && r <= 5) fill = LUDO.green;
      if (r === 7 && c >= 9 && c <= 13) fill = LUDO.yellow;
      if (c === 7 && r >= 9 && r <= 13) fill = LUDO.blue;
      if (r === 6 && c === 1) fill = LUDO.red;
      if (r === 1 && c === 8) fill = LUDO.green;
      if (r === 8 && c === 13) fill = LUDO.yellow;
      if (r === 13 && c === 6) fill = LUDO.blue;
      track.push(<rect key={`${r}-${c}`} x={c * s + 0.25} y={r * s + 0.25} width={s - 0.5} height={s - 0.5} rx="0.6" fill={fill} />);
    }
  const c = 7.5 * s;
  return (
    <svg viewBox="0 0 90 90" className={className} role="img" aria-label="Ludo board with all tokens in their yards">
      <rect width="90" height="90" rx="4" fill="#1c211d" />
      {yards.map(([k, x, y]) => (
        <g key={k}>
          <rect x={x * s + 0.5} y={y * s + 0.5} width={6 * s - 1} height={6 * s - 1} rx="3" fill={LUDO[k]} />
          <rect x={x * s + 6} y={y * s + 6} width={6 * s - 12} height={6 * s - 12} rx="3" fill="#ece7dc" />
          {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => (
            <g key={`${a}${b}`}>
              <circle cx={x * s + 12.5 + a * 11} cy={y * s + 13 + b * 11} r="3.6" fill="#0b0d0c" opacity=".25" />
              <circle cx={x * s + 12.5 + a * 11} cy={y * s + 12.5 + b * 11} r="3.6" fill={LUDO[k]} stroke="#0b0d0c" strokeOpacity=".35" strokeWidth=".6" />
            </g>
          ))}
        </g>
      ))}
      {track}
      <polygon points={`${6 * s},${6 * s} ${c},${c} ${6 * s},${9 * s}`} fill={LUDO.red} />
      <polygon points={`${6 * s},${6 * s} ${c},${c} ${9 * s},${6 * s}`} fill={LUDO.green} />
      <polygon points={`${9 * s},${6 * s} ${c},${c} ${9 * s},${9 * s}`} fill={LUDO.yellow} />
      <polygon points={`${6 * s},${9 * s} ${c},${c} ${9 * s},${9 * s}`} fill={LUDO.blue} />
    </svg>
  );
}

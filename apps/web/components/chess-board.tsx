import { Piece } from './chess-pieces';

const FILES = 'abcdefgh';

function placement(fen: string): (string | null)[][] {
  return fen
    .split(' ')[0]
    .split('/')
    .map((row) => row.split('').flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill(null) : [c])));
}

/** Static board for a FEN. `highlight` marks the last move's squares (e.g. ['b1', 'c3']). */
export function ChessBoard({ fen, highlight = [], label }: { fen: string; highlight?: string[]; label?: string }) {
  const rows = placement(fen);
  return (
    <div role="img" aria-label={label ?? 'Chess position'} className="relative aspect-square w-full overflow-hidden rounded-[10px] ring-1 ring-black/40">
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {rows.map((row, r) =>
          row.map((p, f) => {
            const sq = FILES[f] + (8 - r);
            const dark = (r + f) % 2 === 1;
            const hi = highlight.includes(sq);
            return (
              <div
                key={sq}
                className="relative"
                style={{ background: dark ? 'var(--color-square-dark)' : 'var(--color-square-light)' }}
              >
                {hi && <div className="absolute inset-0" style={{ background: 'rgb(212 162 76 / .42)' }} />}
                {f === 0 && (
                  <span className="absolute left-[3px] top-[1px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>
                    {8 - r}
                  </span>
                )}
                {r === 7 && (
                  <span className="absolute bottom-[1px] right-[3px] font-mono text-[9px] leading-none opacity-70" style={{ color: dark ? 'var(--color-square-light)' : 'var(--color-square-dark)' }}>
                    {FILES[f]}
                  </span>
                )}
                {p && (
                  <div className="absolute inset-[3%] transition-transform duration-300">
                    <Piece code={p} />
                  </div>
                )}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}

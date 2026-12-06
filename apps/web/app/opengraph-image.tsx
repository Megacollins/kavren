import { ImageResponse } from 'next/og';

// The picture shown when a Kavren link is shared in WhatsApp, Telegram, X and so on.
export const alt = 'Kavren: pool, chess, checkers and Ludo. Free to play in your browser.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const BALLS = ['#f2c230', '#2a56b8', '#c8382e', '#5b3590', '#e07a26', '#23744a'];

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #17442f 0%, #0b0d0c 62%)', color: '#ece7db' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="7" fill="#24664a" />
            <rect x="8" y="7" width="4.2" height="18" rx="1" fill="#ece7db" />
            <path d="M12.2 16.6 L21.6 25 h-5.6 l-6.4 -5.8z" fill="#ece7db" />
            <path d="M12.2 15.4 L17.4 10.2" stroke="#ece7db" strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="22.6" cy="8.8" r="3.2" fill="#d4a24c" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: 4 }}>KAVREN</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 92, fontWeight: 700, lineHeight: 1.08 }}>Your table.</div>
          <div style={{ fontSize: 92, fontWeight: 700, lineHeight: 1.08 }}>Any opponent.</div>
          <div style={{ marginTop: 26, fontSize: 36, color: '#b9b5a8' }}>Pool, chess, checkers and Ludo. Free in your browser.</div>
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          {BALLS.map((c) => <div key={c} style={{ width: 46, height: 46, borderRadius: 23, background: c }} />)}
        </div>
      </div>
    ),
    size,
  );
}

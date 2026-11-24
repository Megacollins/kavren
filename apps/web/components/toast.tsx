'use client';

// Toast notifications: short, non-blocking messages ("Room code copied", "Signature cancelled",
// "Circuit #12 published"). Announced to screen readers through a polite live region.

import { createContext, useCallback, useContext, useRef, useState } from 'react';

type Tone = 'info' | 'success' | 'error';
interface Toast { id: number; tone: Tone; text: string; href?: string; linkText?: string }

const Ctx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(Ctx);

const TONE: Record<Tone, string> = {
  info: 'border-line-strong',
  success: 'border-felt-light',
  error: 'border-ember',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = next.current++;
      setList((l) => [...l.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.tone === 'error' ? 8000 : 4500);
    },
    [dismiss],
  );
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6">
        {list.map((t) => (
          <div key={t.id} className={`pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl border-l-4 bg-surface px-4 py-3 text-sm text-bone shadow-[0_12px_30px_rgba(0,0,0,.45)] ring-1 ring-line ${TONE[t.tone]}`}>
            <span className="flex-1">
              {t.text}
              {t.href && (
                <a href={t.href} target={t.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="ml-2 text-brass underline underline-offset-2">
                  {t.linkText ?? 'View'}
                </a>
              )}
            </span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-muted hover:text-bone">×</button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

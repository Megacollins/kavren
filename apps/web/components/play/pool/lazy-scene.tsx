'use client';

// Loads the 3D table on demand. A slow connection gets an honest message and a failed download a retry,
// instead of an endless "Setting up the table" or a crashed page.

import { useEffect, useState, type ComponentProps, type ComponentType } from 'react';
import type { PoolScene as Scene } from './scene';

type Props = ComponentProps<typeof Scene>;
let ready: ComponentType<Props> | null = null;

export function PoolScene(p: Props) {
  const [Table, setTable] = useState<ComponentType<Props> | null>(() => ready);
  const [state, setState] = useState<'loading' | 'slow' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (ready) return setTable(() => ready);
    let live = true;
    setState('loading');
    const t = setTimeout(() => live && setState('slow'), 6000);
    import('./scene')
      .then((m) => {
        ready = m.PoolScene;
        if (live) setTable(() => ready);
      })
      .catch(() => live && setState('failed'))
      .finally(() => clearTimeout(t));
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [attempt]);
  if (Table) return <Table {...p} />;
  return (
    <div className="grid h-full place-items-center p-4 text-center text-sm text-muted" role="status">
      {state === 'loading' && 'Setting up the table…'}
      {state === 'slow' && 'Still downloading the 3D table. Slow connection, hang on…'}
      {state === 'failed' && (
        <span>The 3D table could not be downloaded. <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-brass">Try again</button></span>
      )}
    </div>
  );
}

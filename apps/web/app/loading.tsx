import { Mark } from '@/components/brand';

export default function Loading() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center" role="status" aria-live="polite">
      <div className="animate-pulse"><Mark size={40} /></div>
      <span className="sr-only">Loading</span>
    </div>
  );
}

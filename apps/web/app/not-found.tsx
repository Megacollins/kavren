import { ButtonLink } from '@/components/brand';

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[70dvh] max-w-6xl flex-col items-start justify-center px-4 py-24 sm:px-6">
      <p className="eyebrow">404 · Scratch</p>
      <h1 className="display mt-4 text-[3rem] sm:text-[4.5rem]">Missed the pocket.</h1>
      <p className="mt-4 max-w-md text-bone-2">That page is not on the table. It may have moved, or the link was mistyped.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink href="/">Back to Kavren</ButtonLink>
        <ButtonLink href="/play" variant="ghost">Choose a game</ButtonLink>
      </div>
    </section>
  );
}

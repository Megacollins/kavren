import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms of Service' };

export default function Terms() {
  return (
    <article className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Draft · last updated 23 November 2026</p>
      <h1 className="display mt-3 text-[2.4rem]">Terms of Service</h1>
      <div className="mt-8 space-y-5 text-sm leading-relaxed text-bone-2">
        <p>This draft sets out the basic terms for Kavren during early access. It will be replaced by reviewed terms before public launch.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">Play</h2>
        <p>Kavren is free to play. There is no real-money wagering. Do not cheat, use outside assistance in rated games, or harass other players.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">Circuits you publish</h2>
        <p>When you publish a circuit opponent, it is recorded on X Layer through TapeOut and held by your wallet. Its logic is public. You are responsible for what you publish, and on-chain fees are paid by you to the networks involved.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">Early access</h2>
        <p>Features may change, and data from early access may be reset. On-chain records cannot be reset.</p>
      </div>
    </article>
  );
}

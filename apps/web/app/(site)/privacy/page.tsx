import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Policy' };

export default function Privacy() {
  return (
    <article className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <p className="eyebrow">Draft · last updated 23 November 2026</p>
      <h1 className="display mt-3 text-[2.4rem]">Privacy Policy</h1>
      <div className="mt-8 space-y-5 text-sm leading-relaxed text-bone-2">
        <p>This draft describes how Kavren handles information during early access. It will be replaced by a reviewed policy before public launch.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">What we collect</h2>
        <p>The display name you choose, your match records (moves, results, ratings), and basic technical logs needed to run the service. If you connect a wallet, its public address.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">What we do not collect</h2>
        <p>We do not use advertising trackers or sell personal data. The site sets no tracking cookies.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">Public blockchain records</h2>
        <p>Circuits you publish and tournament records written to X Layer are public and permanent by design. We cannot delete them.</p>
        <h2 className="pt-2 text-base font-semibold text-bone">Contact</h2>
        <p>Send questions about privacy through the <a href="#contact" className="text-bone underline underline-offset-4 hover:text-brass">contact details in the footer</a>.</p>
      </div>
    </article>
  );
}

// Native <details> disclosure: keyboard and screen-reader accessible with no script.

const QA = [
  {
    q: 'Is Kavren free?',
    a: 'Yes. All four games are free to play, online and against circuit opponents. There is no real-money wagering and no token you need to buy.',
  },
  {
    q: 'Do I need a crypto wallet?',
    a: 'No. You can play everything as a guest or with an account. A wallet is only needed if you want to publish your own circuit opponent or enter tournaments whose results are recorded on X Layer.',
  },
  {
    q: 'What is a circuit opponent?',
    a: 'A computer opponent whose way of choosing moves is a small logic circuit. The game lists every legal move, the circuit rates each one, and the best-rated move is played. The circuit is published on X Layer through TapeOut, so anyone can run it and confirm the choice.',
  },
  {
    q: 'Can I make my own opponent?',
    a: 'Yes. In the Circuit Studio you start from a template, adjust what your opponent values, and test it against real positions. When you publish it, it becomes a circuit you own, and other players can choose to face it.',
  },
  {
    q: 'What do I own when I publish a circuit?',
    a: 'The published circuit is a token in your wallet on X Layer. Whoever holds it is its owner. The circuit itself, its logic, is public and can be run by anyone.',
  },
  {
    q: 'How does multiplayer work?',
    a: 'Quick match pairs you with a player at a similar level. Private rooms give you a link to share with friends. If you drop, you can rejoin the same match from where it stopped.',
  },
  {
    q: 'How do tournaments work?',
    a: 'Each season runs brackets for each game. Entry and final results are recorded on X Layer, so the standings are a public record rather than a number on our server.',
  },
  {
    q: 'Which devices can I play on?',
    a: 'Any modern browser on desktop or mobile. Pool plays best in landscape on phones.',
  },
];

export function Faq() {
  return (
    <div className="divide-y divide-line border-y border-line">
      {QA.map((x) => (
        <details key={x.q} className="group py-1">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-left font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
            {x.q}
            <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line text-bone-2 transition-transform duration-200 group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="pb-5 pr-10 text-sm leading-relaxed text-bone-2">{x.a}</p>
        </details>
      ))}
    </div>
  );
}

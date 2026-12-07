// Native <details> disclosure: keyboard and screen-reader accessible with no script.

const QA = [
  {
    q: 'Is Kavren free?',
    a: 'Yes. All four games are free to play, online and against circuit opponents. There is no real-money wagering and nothing to buy. The only cost is optional: publishing your own circuit opponent costs TapeOut’s 0.0013 OKB fee plus gas, plus transistors (free from the Kavren faucet when stocked, otherwise 0.01 BEM).',
  },
  {
    q: 'Do I need a crypto wallet?',
    a: 'No. You play as a guest: pick a name and you are in. A wallet is only needed if you want to publish your own circuit opponent or enter tournaments whose results are recorded on X Layer.',
  },
  {
    q: 'What is a circuit opponent?',
    a: 'A computer opponent whose way of choosing moves is a small logic circuit. The game lists every legal move, the circuit rates each one, and the best-rated move is played. The circuit is published on X Layer through TapeOut, so anyone can run it and confirm the choice.',
  },
  {
    q: 'Can I make my own opponent?',
    a: 'Yes. In the Circuit Studio you start from one of Kavren’s opponents, adjust what it values, and test it against the original. Publishing it from your own wallet costs TapeOut’s 0.0013 OKB fee plus gas, plus transistors (free from the Kavren faucet when stocked, otherwise 0.01 BEM). It becomes a circuit you own, and other players can choose to face it.',
  },
  {
    q: 'What do I own when I publish a circuit?',
    a: 'The published circuit is a token in your wallet on X Layer. Whoever holds it is its owner. The circuit itself, its logic, is public and can be run by anyone.',
  },
  {
    q: 'Which rules do you use for checkers and Ludo?',
    a: 'You choose. Checkers comes as English (8×8) or Nigerian Draft (10×10), where kings fly across the board, pieces can capture backward, and you must capture but choose which capture. Ludo comes as Classic, with one die, or Naija, with two dice: use each on a different token, or both on one. With 2 players, each player holds two houses. Capture a token and it goes back to base, while yours finishes straight away. Only a 6 on one die brings a token out; two dice that add up to 6 don’t count. Each has a “How it plays” sheet, and its own matchmaking and ratings.',
  },
  {
    q: 'Can we play with our own house rules?',
    a: 'Yes, in private rooms and on one device. Naija Ludo can use one die or two, blockades, no home without a kill, must capture, and three sixes losing the turn. Nigerian Draft can stop pieces capturing backward, or end the game when a player has one piece left. Everyone sees the full rules before joining. Rated games use one fixed set.',
  },
  {
    q: 'How does multiplayer work?',
    a: 'Quick match pairs you with the next player looking for the same game and rules, and those games are rated. Private rooms give you a link or code to share with friends. If you drop, you can rejoin the same match from where it stopped; a player gone for 90 seconds loses.',
  },
  {
    q: 'How do tournaments work?',
    a: 'Tournaments are single-elimination brackets for one game. You enter by signing with a wallet (Kavren pays the gas), and the entries, every result and the champion are recorded on X Layer, so the bracket is a public record rather than a number on our server.',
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

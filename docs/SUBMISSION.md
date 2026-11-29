# Submission form answers

Draft answers for the X Layer TapeOut Accelerate Google Form. Deadline: **2026-12-07 23:59 UTC**.
Copy each block into the matching field; adjust wording to the form's exact questions.

## Project name

Kavren

## One-line description

Pool, chess, checkers and Ludo against friends, players worldwide, and computer opponents whose every move is chosen by a TapeOut circuit on X Layer.

## Access link

- Website: https://kavren-alpha.vercel.app
- Game lobby: https://kavren-alpha.vercel.app/home
- Code: https://github.com/Megacollins/kavren
- Demo video: _(add link)_

## Processor contract and circuit IDs

- Kavren processor (TapeOut circuits contract, X Layer 196): `0x78e0e9f8898161792b34118c966a5674c3960f49`
- Circuit IDs: **1–11**
  - 1 Chess Aggressor, 2 Chess Guardian
  - 3 Checkers Aggressor, 4 Checkers Guardian, 5 Checkers Balanced
  - 6 Ludo Aggressor, 7 Ludo Guardian, 8 Ludo Balanced
  - 9 Pool Aggressor, 10 Pool Guardian, 11 Pool Balanced
- Kavren transistors (ERC-1155): `0xcbc0cedc1804a4949cec62106845f15148c20457`
- KavrenTournaments: `0x50827ac5376454271c14acccc1407ae2406d73e6` (source verified on Sourcify)

## Product / service

Kavren is a games platform for four of the world's most played classic games: 8-ball pool (3D table), chess, checkers and Ludo. You can play a friend on the same device, play people online (rated quick match or private rooms by code), enter tournaments, or play **circuit opponents**.

A circuit opponent is a computer player whose decision logic is a NAND circuit taped out on X Layer. For every move, the game lists the legal options and describes each with 8 yes/no features (for chess: capture, good trade, check, leaves a piece hanging, promotion, centre, development, mate). The circuit scores every option through `eval()` on X Layer and the best one is played. A panel beside the board shows every option, its score, that it was computed on X Layer, and that a local run of the same netlist agrees. Anyone can call `eval()` themselves and get the same answer.

In Circuit Studio, players design their own opponent by tuning 8 weights, test it against the original in the browser, and tape it out from their own wallet. The Gallery lists every circuit; any can be played or remixed.

Tournaments are single-elimination brackets recorded on X Layer: entry is a wallet signature (Kavren pays the gas), the bracket seed is committed before entries and revealed at start, and every result is posted with the hash of a match record anyone can replay.

## Which TapeOut features it uses

- **createCPU**: the Kavren processor, created through the TapeOut factory
- **Transistors**: minted to build each circuit (one per NAND gate)
- **tapeout()**: 11 opponent circuits by Kavren; players tape out their own from Circuit Studio
- **eval()**: called for every circuit decision in every game (one Multicall3 call scores all options)
- **Circuit NFTs**: each opponent is an ERC-721, owned by its author
- **TAP-02 netlist format**: Kavren's compiler emits TAP-02; its evaluator passes the TAP-02 conformance vectors and cross-checks every on-chain answer

## Target users and how we reach them

- Casual players of classic games worldwide. Ludo and pool are especially popular across Africa and South Asia. No wallet or payment needed to play: a name is enough.
- Players who want an opponent they can understand: circuit opponents show why they chose each move.
- Builders who design and share their own opponents.
- Reach: private-room links shared in WhatsApp and Telegram groups (where Ludo and pool communities already live); tournaments with public, shareable brackets; X Layer and TapeOut community events.

## Revenue model

No real-money wagering. Planned:
- Sponsored and branded tournaments
- Premium cosmetics (tables, cues, boards, pieces)
- A fee on circuit trades when players sell the opponents they create
- Paid tournament hosting for communities

## Why users pay and keep coming back

Ratings per game, seasonal tournaments with an on-chain record, rooms with friends, and a growing set of opponents to beat, including ones other players built. Cosmetics and sponsored tournaments monetise players who already return; circuit authors earn when their opponents are popular.

## What was built during the event

Everything. The first commit is dated 2026-11-23: the four game engines and pool physics, the 3D pool table, the TAP-02 evaluator and weights-to-NAND compiler, the strategies, the Kavren processor and 11 published circuits, the online game server (accounts, Elo, rooms, quick match, clocks, reconnects), the tournament contract and server, Circuit Studio and Gallery, profiles and replays, the lobby and the website.

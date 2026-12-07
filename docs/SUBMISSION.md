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
- Demo video: https://youtu.be/4odJuOAau7M

## Processor contract and circuit IDs

- Kavren processor (TapeOut circuits contract, X Layer 196): `0x78e0e9f8898161792b34118c966a5674c3960f49`
- Circuit IDs: **1–11**
  - 1 Chess Aggressor, 2 Chess Guardian
  - 3 Checkers Aggressor, 4 Checkers Guardian, 5 Checkers Balanced
  - 6 Ludo Aggressor, 7 Ludo Guardian, 8 Ludo Balanced
  - 9 Pool Aggressor, 10 Pool Guardian, 11 Pool Balanced
- Kavren transistors (ERC-1155): `0xcbc0cedc1804a4949cec62106845f15148c20457`
- KavrenLeague: `0x66df9164f8ba428860a1697181b9eb0237f8181e` (source verified on Sourcify)
- KavrenTournaments: `0x50827ac5376454271c14acccc1407ae2406d73e6` (source verified on Sourcify)

## Product / service

Kavren is a games platform for four of the world's most played classic games: 8-ball pool (3D table), chess, checkers and Ludo. You can play a friend on the same device, play people online (rated quick match or private rooms by code), enter tournaments, or play **circuit opponents**.

A circuit opponent is a computer player whose decision logic is a NAND circuit taped out on X Layer. For every move, the game lists the legal options and describes each with 8 yes/no features (for chess: capture, good trade, check, leaves a piece hanging, promotion, centre, development, mate). The circuit scores every option through `eval()` on X Layer and the best one is played. A panel beside the board shows every option, its score, that it was computed on X Layer, and that a local run of the same netlist agrees. Anyone can call `eval()` themselves and get the same answer.

In Circuit Studio, players design their own opponent by tuning 8 weights, test it against the original in the browser, and tape it out from their own wallet. The Gallery lists every circuit; any can be played or remixed.

The **Circuit League** runs every week: published circuits play each other in all four games, every decision made by `eval()` on X Layer, with every result, replay hash and champion recorded by the KavrenLeague contract. A circuit owner enters with one wallet signature, for free. Every game has a replay where anyone can re-check a decision on X Layer, and the champion can be challenged with one click.

**Regional rules:** players choose the version they know. Checkers comes as English (8×8) or Nigerian Draft (10×10), and Ludo as Classic or two-dice Naija Ludo, each with its own matchmaking and ratings, and options hosts can set in private rooms. The same on-chain circuits play all of them.

Tournaments are single-elimination brackets recorded on X Layer: entry is a wallet signature (Kavren pays the gas), the bracket seed is committed before entries and revealed at start, and every result is posted with the hash of a match record anyone can replay.

## Which TapeOut features it uses

- **createCPU**: the Kavren processor, created through the TapeOut factory
- **Transistors**: minted to build each circuit (one per NAND gate)
- **tapeout()**: 11 opponent circuits by Kavren; players tape out their own from Circuit Studio
- **eval()**: called for every circuit decision in every game, including every league game (one Multicall3 call scores all options)
- **Circuit NFTs**: each opponent is an ERC-721, owned by its author
- **TAP-02 netlist format**: Kavren's compiler emits TAP-02; its evaluator passes the TAP-02 conformance vectors and cross-checks every on-chain answer

## Who it is for

- **Strategy tinkerers and builders.** People who enjoy tuning a bot more than grinding a ladder. Circuit Studio turns eight sliders into a real on-chain circuit with no code, and the league gives that circuit something to win.
- **Mobile players where Ludo, draughts and pool are already everyday games**, such as Nigeria, India, Pakistan and Bangladesh. Kavren runs in a phone browser, and a name is enough to play: no app, wallet or payment.
- **How we reach them:** private-room links that open straight into a game, which suit the WhatsApp and Telegram groups these games are already organised in; a champion circuit to beat every week; league tables and replays worth sharing; X Layer and TapeOut community channels for builders.

## Why they come back

1. **The weekly Circuit League.** New leagues open every Monday. A builder tunes a circuit, enters it with one signature, watches its games move by move, and returns with a better one.
2. **Beat the champion.** Every finished league leaves one circuit per game at the top, one click away as an opponent.
3. **Elo.** Rated quick matches move a separate rating in each game.

## How Kavren earns

Basic play stays free, and there is no real-money wagering.

| Stream | Status |
|---|---|
| Circuit publishing | Publishing already has a live on-chain price (TapeOut's 0.0013 OKB tapeout fee and transistor mint fee), which goes to TapeOut, not Kavren. A small Kavren service fee on top is **planned** |
| Marketplace | **Planned:** a 5–10% cut when players rent or sell circuits. The groundwork is live: each circuit is an NFT with its owner, play count and league record shown |
| Hosted tournaments and leagues | **Planned:** paid private competitions for clubs, streamers and sponsors, on the two contracts already live |
| Cosmetics | **Later:** tables, cues, boards and pieces |

## What was built during the event

Everything. The first commit is dated 2026-11-23: the four game engines and pool physics, the 3D pool table, the TAP-02 evaluator and weights-to-NAND compiler, the strategies, the Kavren processor and 11 published circuits, the online game server (accounts, Elo, rooms, quick match, clocks, reconnects), the tournament contract and server, the Circuit League contract, server and pages, Circuit Studio and Gallery, circuit pages with decision history, the leaderboard, profiles and replays, the lobby and the website.

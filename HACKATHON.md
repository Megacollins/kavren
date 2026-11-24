# Kavren · X Layer TapeOut Accelerate submission

**Live:** https://kavren-alpha.vercel.app
**Event:** X Layer TapeOut Accelerate (Oct 16 – Dec 7, 2026). All code in this repository was written during the event; the first commit is dated 2026-11-23.

## In one paragraph

Kavren is a games platform (8-ball pool, chess, checkers and Ludo) where the computer opponents are TapeOut circuits on X Layer. Every move a circuit opponent makes is chosen by calling that circuit's `eval()` on X Layer: the game scores every legal option through the circuit and plays the best one, and anyone can re-run it and get the same answer. Players can play friends online, enter rated quick matches, and enter tournaments whose entries, results and champion are recorded in a contract on X Layer.

## How TapeOut is used

| TapeOut primitive | In Kavren |
|---|---|
| Processor (`createCPU`) | The **Kavren processor**, created through the TapeOut factory |
| Transistors (NAND) | Minted to build each opponent; every gate burns one |
| Circuits (`tapeout`) | **11 opponent circuits**: Aggressor, Guardian and Balanced for checkers, Ludo and pool, plus Aggressor and Guardian for chess |
| `eval()` | Called from the player's browser for **every** circuit decision in every game: one Multicall3 call scores all legal options |
| Circuit NFTs | Each opponent is an ERC-721 owned by the Kavren owner wallet |
| TAP-02 netlist format | Our compiler emits TAP-02 netlists; our TypeScript evaluator passes all TAP-02 conformance vectors and is used to cross-check every on-chain answer |

A personality is a set of 8 weights over 8 feature bits that describe a candidate move (for chess: capture, good trade, check, hangs, promotion, centre, development, mate). The compiler turns the weights into a NAND adder tree; the circuit's output is the move's score. The same position and the same circuit always give the same move. The feature layouts are versioned, and a test fails if anyone changes the weights of a published circuit.

## How X Layer is used

| | |
|---|---|
| Circuit opponents | Every circuit decision is computed by `eval()` on X Layer (with a labelled local fallback if the RPC does not answer) |
| Ownership | The processor, transistors and all 11 circuits are owned by the Kavren owner wallet |
| Tournaments | `KavrenTournaments` contract: creation, gasless registration (EIP-712 signature relayed by the organizer), a bracket seed committed at creation and revealed at start, every match result with the keccak256 of the full match record, and the champion |

## Deployed contracts and circuits (X Layer, chain 196)

**Kavren processor** (TapeOut circuits contract, ERC-721): [`0x78e0e9f8898161792b34118c966a5674c3960f49`](https://www.okx.com/web3/explorer/xlayer/address/0x78e0e9f8898161792b34118c966a5674c3960f49)
**Kavren transistors** (ERC-1155): [`0xcbc0cedc1804a4949cec62106845f15148c20457`](https://www.okx.com/web3/explorer/xlayer/address/0xcbc0cedc1804a4949cec62106845f15148c20457)
**createCPU tx:** [`0x3ae00ceb…4f94`](https://www.okx.com/web3/explorer/xlayer/tx/0x3ae00ceb8565a73d5f021f9f5c71905d15db076fe5c57df12543277405ea4f94) (block 76,685,421)
TapeOut factory: `0x1f09daefa827f02cbb40967cc91b259763760761`

| Circuit ID | Game | Personality | Gates | Tapeout tx |
|---|---|---|---|---|
| 1 | Chess | Aggressor | 239 | [`0xfb3d8d8f…68c5`](https://www.okx.com/web3/explorer/xlayer/tx/0xfb3d8d8f87524722e08ddba19067dde0f5a53ee4200817e6b412d0e8496b68c5) |
| 2 | Chess | Guardian | 252 | [`0xbafa89cb…1187`](https://www.okx.com/web3/explorer/xlayer/tx/0xbafa89cb19bb89d0df9cb303c9cc3d4cbb00920aa6f9061d3ad96fbfd8611187) |
| 3 | Checkers | Aggressor | 185 | [`0x768724f8…2757`](https://www.okx.com/web3/explorer/xlayer/tx/0x768724f87804b54b6de57e853b4315763bc6d87b9d868db151a5029d97162757) |
| 4 | Checkers | Guardian | 242 | [`0x35ef8e12…f582`](https://www.okx.com/web3/explorer/xlayer/tx/0x35ef8e128a2c0ff6ded0bc23755684f99fcf52a223288a7cbd383ea2d442f582) |
| 5 | Checkers | Balanced | 239 | [`0x0a2cebe2…6ff1d`](https://www.okx.com/web3/explorer/xlayer/tx/0x0a2cebe27c5a3ce55c01383a6472f301c0f26b2805b4a410bb76483fe8f6ff1d) |
| 6 | Ludo | Aggressor | 221 | [`0xf6bbb093…f118`](https://www.okx.com/web3/explorer/xlayer/tx/0xf6bbb093bb54dc0916e41fb200db5cd609aacc8f00c6873ee17628ad95d3f118) |
| 7 | Ludo | Guardian | 218 | [`0x6abe0a76…5e77`](https://www.okx.com/web3/explorer/xlayer/tx/0x6abe0a76f15541bc40769e1e8093553ac84537aff1abfbdc17e5d994d4da5e77) |
| 8 | Ludo | Balanced | 247 | [`0xfa94338a…6eac4`](https://www.okx.com/web3/explorer/xlayer/tx/0xfa94338a7c7f3c2a0a2ff2f20392afb58b4698815072b822b8b72d101d16eac4) |
| 9 | Pool | Aggressor | 183 | [`0xee69e3e2…7395`](https://www.okx.com/web3/explorer/xlayer/tx/0xee69e3e2dd61ecc6d06509aef0e996a0c36fa41a27ebcf4910bee4e484c07395) |
| 10 | Pool | Guardian | 289 | [`0xc93310c9…0aec`](https://www.okx.com/web3/explorer/xlayer/tx/0xc93310c9a8612dcbeebc0a061e985118adf3fde40b11b35afa04d5ca47fe0aec) |
| 11 | Pool | Balanced | 207 | [`0xa48bb58d…4381`](https://www.okx.com/web3/explorer/xlayer/tx/0xa48bb58d1bd7acdf49c1cfe1dc4180f64dbabd6ba8a43ab17986b01562054381) |

All 11 were checked on mainnet: netlist bytes equal the compiler output, and `eval()` equals the weighted sum on all 256 inputs (`node tools/publish/verify.ts`, `node poc/scripts/mainnet-verify.ts`).

**KavrenTournaments:** [`0x50827ac5376454271c14acccc1407ae2406d73e6`](https://www.okx.com/web3/explorer/xlayer/address/0x50827ac5376454271c14acccc1407ae2406d73e6), source verified on Sourcify (exact match). Deploy tx [`0x3043d574…5686`](https://www.okx.com/web3/explorer/xlayer/tx/0x3043d574c264c43fc035a23f928fc0d2c8aac1f99ccc90c92d6aae6bd43d5686), block 76,708,617.
Admin: `0x7d6c05edac00af30054659ad65e10481be3f4997` (owner wallet). Organizer: `0x6246394B8Daac113962b6aC667918c3D3b5bE871` (game server wallet; pays players' registration gas).
**Tournament #1, "Kavren Open #1"** (chess, 8 players): created in [`0x9d4796c7…e26c`](https://www.okx.com/web3/explorer/xlayer/tx/0x9d4796c765b14d9fbef2b8f99c915a9b1f998a2bdc878618ef67b9fa9ae5e26c).

## How to check it yourself

1. Open https://kavren-alpha.vercel.app/play/checkers and make a move. The opponent panel reads *"Scored by eval() on X Layer in … ms · local check agrees"* and links to the circuit's tapeout transaction.
2. Call `eval(id, inputs)` on the processor yourself; the inputs are the packed feature bits shown by the panel.
3. Tournaments: compare `keccak256(seed)` revealed at start with the commitment stored at creation; fetch any result's record from `/api/tournaments/<id>/records/<round>/<index>` and check its keccak256 against the `MatchRecorded` event.
4. Any finished online match: open `/replay/<match id>` (linked from every match history). Each position is rebuilt in your browser from the revealed seed and the recorded moves with the same open engines the server uses.

## What is new in this event

Everything in this repository: the four game engines and pool physics, the 3D pool table, the netlist evaluator and compiler, the strategies, the 11 published circuits, the Kavren processor, the online game server, accounts and Elo, the tournament contract and its server, the Circuit Studio and Gallery, public profiles and the replay viewer, and the website. The commit history shows the order of work.

## Target users and how we reach them

- **Casual players of classic games**, globally. Pool, chess, checkers and Ludo are played by hundreds of millions; Ludo especially across Africa and South Asia. No wallet or payment is needed to play; a name is enough.
- **Players who like a challenge they can understand**: circuit opponents show why they chose each move.
- **Builders and tinkerers** who will design and publish their own opponents (Circuit Studio, next).
- **Reach**: private-room links that friends open straight into a game; tournaments with public brackets that are worth sharing; X Layer and TapeOut community events; Ludo and pool communities on WhatsApp and Telegram, where invite links are the natural format.

## Why people return, and how Kavren can earn

- **Return**: ratings per game, seasonal tournaments with an on-chain record, friends' rooms, and a growing set of opponents to beat.
- **Revenue (not in the MVP, no real-money wagering)**: sponsored and branded tournaments; premium cosmetics (tables, cues, boards, pieces); a fee on the TapeOut circuit market when players trade the opponents they create; tournament hosting for communities.

## Honest limits

- Tournament results are attested by the organizer (the game server). They are verifiable afterwards, since each result carries the hash of a match record that replays with the open engines, but the contract does not referee games itself.
- Circuit Studio (players designing and publishing their own opponents in the browser) is not built yet; the 11 opponents were published with the project's own tools.
- The pool physics is simplified (no throw, flat cushions).
- Live games are held in the server's memory; a server restart ends games in progress. Accounts, ratings, history and tournaments persist.

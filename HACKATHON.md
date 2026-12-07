# Kavren · X Layer TapeOut Accelerate submission

**Live:** https://kavren-alpha.vercel.app (website) · https://kavren-alpha.vercel.app/home (game lobby)
**Event:** X Layer TapeOut Accelerate (Oct 16 – Dec 7, 2026). All code in this repository was written during the event; the first commit is dated 2026-11-23.

## In one paragraph

Kavren is a games platform (8-ball pool, chess, checkers and Ludo) where the computer opponents are TapeOut circuits on X Layer. Every move a circuit opponent makes is chosen by calling that circuit's `eval()` on X Layer: the game scores every legal option through the circuit and plays the best one, and anyone can re-run it and get the same answer. Players can play friends online, enter rated quick matches, enter tournaments whose entries, results and champion are recorded in a contract on X Layer, and design their own circuit opponent in Circuit Studio and tape it out from their own wallet. Every week those circuits meet in the **Circuit League**: they play each other in all four games, every decision made by `eval()` on X Layer, with results, replay hashes and champions recorded on chain. Then anyone can try to beat the champion.

## How TapeOut is used

| TapeOut primitive | In Kavren |
|---|---|
| Processor (`createCPU`) | The **Kavren processor**, created through the TapeOut factory |
| Transistors (NAND) | Minted to build each opponent; every gate burns one |
| Circuits (`tapeout`) | **11 opponent circuits**: Aggressor, Guardian and Balanced for checkers, Ludo and pool, plus Aggressor and Guardian for chess |
| `eval()` | Called from the player's browser for **every** circuit decision in every game, and by the league server for every decision in every league game: one Multicall3 call scores all options. A **Verify** button repeats the call from the reader's own browser |
| Circuit NFTs | Each opponent is an ERC-721 owned by the Kavren owner wallet; player-made opponents are owned by their author |
| Circuit Studio | Players tune 8 weights, test the result against the original in the browser, then mint transistors and call `tapeout()` on the Kavren processor from their own wallet. The server lists a circuit in the Gallery only after checking on chain that its netlist equals the compiler output for the listed weights and that the signer owns the circuit NFT |
| TAP-02 netlist format | Our compiler emits TAP-02 netlists; our TypeScript evaluator passes all TAP-02 conformance vectors and is used to cross-check every on-chain answer |

A personality is a set of 8 weights over 8 feature bits that describe a candidate move (for chess: capture, good trade, check, hangs, promotion, centre, development, mate). The compiler turns the weights into a NAND adder tree; the circuit's output is the move's score. The same position and the same circuit always give the same move. The feature layouts are versioned, and a test fails if anyone changes the weights of a published circuit.

### TapeOut in each game

| Game | Circuits | What the circuit scores |
|---|---|---|
| Chess | #1, #2 | Every legal move, on: capture, good trade, check, leaves a piece hanging, promotion, centre, development, checkmate |
| Checkers | #3, #4, #5 | Every legal move, on: capture, multiple capture, crowning, allows a capture, breaks the back row, centre, king move, edge |
| Ludo | #6, #7, #8 | Every movable token, on: leaves the yard, captures, lands safe, finishes, enters the home column, threatened after, escapes a threat, lead token |
| 8-ball pool | #9, #10, #11 | A set of candidate shots, on: clear path, easy cut, medium cut, short pot, firm, 8-ball, long shot, safety |

## How X Layer is used

| | |
|---|---|
| Circuit opponents | Every circuit decision is computed by `eval()` on X Layer (with a labelled local fallback if the RPC does not answer) |
| Circuit League | `KavrenLeague` contract: entrants are circuits, not wallets. It checks `ownerOf()` on the Kavren processor at entry, stores a seed commitment before entries and the seed at start, records every result with its replay hash, adds up the points itself, and rejects a champion who is not a top scorer |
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
**Tournament #1, "Kavren Open #1"** (chess, 8 players): created in [`0x9d4796c7…e26c`](https://www.okx.com/web3/explorer/xlayer/tx/0x9d4796c765b14d9fbef2b8f99c915a9b1f998a2bdc878618ef67b9fa9ae5e26c); registration closed with one entry, so it could not start.
**Tournament #2, "Kavren Open #2"** (chess, 8 players): registration closed with no entries. Created in [`0x8701b1f1…8995`](https://www.okx.com/web3/explorer/xlayer/tx/0x8701b1f1aa27c6bc862cda0e72a93f2d74332e4c6af23096198837a336528995). No tournament has been played on mainnet yet; the full flow is tested against a local chain.

**KavrenLeague:** [`0x66df9164f8ba428860a1697181b9eb0237f8181e`](https://www.okx.com/web3/explorer/xlayer/address/0x66df9164f8ba428860a1697181b9eb0237f8181e), source verified on Sourcify (exact match). Deploy tx [`0x9438487d…b073`](https://www.okx.com/web3/explorer/xlayer/tx/0x9438487d50a7bbec0cfd3b928831724ac0438b948089985aeff282100261b073), block 77,808,145. Same admin and organizer as above.

**Season 1** (6 December 2026, all four leagues finished): 20 games, 1,327 decisions made by `eval()` on X Layer. Chess and checkers ended level on points and were settled by the published tiebreak.

| League | Game | Games | Champion | Created | Started | Results | Champion tx |
|---|---|---|---|---|---|---|---|
| [#1](https://kavren-alpha.vercel.app/league/1) | Chess | 2 | Aggressor #1 (tiebreak) | [`0x6add4458…2062`](https://www.okx.com/web3/explorer/xlayer/tx/0x6add4458455f075bec32c26fcb3b60be3490b6bba6df75c5bb9121311e4c2062) | [`0x675073b5…384d`](https://www.okx.com/web3/explorer/xlayer/tx/0x675073b5b8f6630c0fbff7ab36a49b8d36834d988a0c9e8808f881f8d5a7384d) | [`0x1120cbad…5efb`](https://www.okx.com/web3/explorer/xlayer/tx/0x1120cbad7978e2563cedb4a989687f7a2453b7e51d11b7f1b9444f30845c5efb) | [`0xddd34206…e133`](https://www.okx.com/web3/explorer/xlayer/tx/0xddd3420666801c55e552c4dfa9cee1171523292a955eef248fd786de0268e133) |
| [#2](https://kavren-alpha.vercel.app/league/2) | Checkers | 6 | Aggressor #3 (tiebreak) | [`0x898c2559…d3f7`](https://www.okx.com/web3/explorer/xlayer/tx/0x898c2559b997c491b22d2ecc0bf048d5e9307246e80853680c3e44719a17d3f7) | [`0x628a271e…9bc8`](https://www.okx.com/web3/explorer/xlayer/tx/0x628a271e91c5a2a025a565c5968601ef6b0c9065e3ff39a3d534f864754f9bc8) | [`0x99991a5d…3a5d`](https://www.okx.com/web3/explorer/xlayer/tx/0x99991a5df4ce05d7676c646aea31b5117900484d94b5bd65b5c99f4e90073a5d) | [`0xe2c3d25e…adb4`](https://www.okx.com/web3/explorer/xlayer/tx/0xe2c3d25e190161843192e250f5d8243c50214d593ecb9a04c624fe766c2eadb4) |
| [#3](https://kavren-alpha.vercel.app/league/3) | Ludo | 6 | Guardian #7 | [`0xc99f44da…dc4d`](https://www.okx.com/web3/explorer/xlayer/tx/0xc99f44daa2bc2599906a33270294ca33269447761f61729df8fb97d5a758dc4d) | [`0x0474cddd…8028`](https://www.okx.com/web3/explorer/xlayer/tx/0x0474cddd51306f4c0e614cadc1f18bed43c22f563de9be3408766e01cd948028) | [`0x872b7a7e…06e0`](https://www.okx.com/web3/explorer/xlayer/tx/0x872b7a7ec4390786b116c011b8c20675e8a778fbc01813e37bdee86b79c806e0) | [`0x7d3576bd…5aa3`](https://www.okx.com/web3/explorer/xlayer/tx/0x7d3576bde3a99984bc0dd554152e8879ea4b77adfbf42a14663f3d99b0eb5aa3) |
| [#4](https://kavren-alpha.vercel.app/league/4) | 8-ball pool | 6 | Balanced #11 | [`0xbe0bca43…7ee4`](https://www.okx.com/web3/explorer/xlayer/tx/0xbe0bca439f8849cc66cc33b08ce11332d63948fe2aea8295193ea8d62e327ee4) | [`0x22cb9026…5710`](https://www.okx.com/web3/explorer/xlayer/tx/0x22cb90265b409ec23f5a304607bafcbde9a76ddfd26895f42d27eca935785710) | [`0xe462df51…e421`](https://www.okx.com/web3/explorer/xlayer/tx/0xe462df513d88fd1be27d509e942182f791092b6b87c99731e250dc121061e421) | [`0x15535078…8454`](https://www.okx.com/web3/explorer/xlayer/tx/0x155350780a3661a34c0177165af462fbd42cf923242a15307575ac1de3348454) |

Every transaction in one list: [docs/ONCHAIN.md](docs/ONCHAIN.md).

## How to check it yourself

1. Open https://kavren-alpha.vercel.app/play/checkers (or pick any game in the lobby) and make a move. The opponent panel reads *"Scored by eval() on X Layer in … ms · local check agrees"* and links to the circuit's tapeout transaction.
2. Call `eval(id, inputs)` on the processor yourself; the inputs are the packed feature bits shown by the panel.
3. Tournaments: compare `keccak256(seed)` revealed at start with the commitment stored at creation; fetch any result's record from `/api/tournaments/<id>/records/<round>/<index>` and check its keccak256 against the `MatchRecorded` event.
4. Circuit League: open any game from https://kavren-alpha.vercel.app/league, step through it, and press **Verify on X Layer** beside a decision. `GET /api/leagues/matches/<id>` returns the exact `record` whose keccak256 is the replay hash in that game's `MatchRecorded` event.
5. Any finished online match: open `/replay/<match id>` (linked from every match history). Each position is rebuilt in your browser from the revealed seed and the recorded moves with the same open engines the server uses.

## What is new in this event

Everything in this repository: the four game engines and pool physics, the 3D pool table, the netlist evaluator and compiler, the strategies, the 11 published circuits, the Kavren processor, the online game server, accounts and Elo, the tournament contract and its server, the Circuit Studio and Gallery, the Circuit League (contract, server and pages), the regional rulesets (Nigerian Draft and Naija Ludo), circuit pages with decision history, the leaderboard, public profiles and the replay viewer, and the website. The commit history shows the order of work.

## Regional rules

Checkers and Ludo are not one game each. Players choose the version they know:

| Game | Default | Regional ruleset |
|---|---|---|
| Checkers | English, 8×8 | **Nigerian Draft**, 10×10: flying kings, men that capture backward, and a free choice between captures. A man that reaches the far row during a capture stops and is crowned. Options: men capture forward only; one piece left loses |
| Ludo | Classic, one die | **Naija Ludo**, two dice, each played on its own on any of your tokens. Two players hold two opposite houses each, as one team of 8 tokens. A token that captures goes straight home. Only a real 6 brings a token out. Options: one die, blockades, no home without a kill, three sixes lose the turn, must capture |

**Why it was added:** players in Nigeria and West Africa already play these versions every day. To them, Ludo with one die or draughts on 64 squares is a different game.

- **The engine enforces every rule and option**, in the browser and again on the server, which refuses anything illegal.
- **No new tapeouts.** Circuits #3–#8 play the regional rulesets with the same eight one-bit inputs, choosing only from the legal moves of that ruleset. A Naija Ludo candidate is a whole turn (which die goes to which token, across both houses with 2 players), then played one die at a time through the same checks as a person's. Against random play, the three checkers circuits each won 40 of 40 games of Nigerian Draft, and the Ludo circuits won at least 119 of 120 at two-player Naija Ludo.
- **Separate matchmaking, ratings and leaderboards** per ruleset, with fixed options in rated play. In private rooms the host sets the options, and guests read the full rules before they join. Match records and replays store both.
- **Tested:** in random games of Nigerian Draft, every position's legal moves were compared with a second, independently written move generator. Naija Ludo was played out under every combination of its options with 2, 3 and 4 players.
- **The league** runs on English and Classic for now. Its data model carries a ruleset, so a regional season can be opened later.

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

## Honest limits

- Circuits see yes/no features. In Naija Ludo, a turn that captures twice looks the same to a circuit as one that captures once; in Nigerian Draft, taking five pieces looks the same as taking two.
- Nigerian Draft and Naija Ludo have no single official rulebook. The rated settings are our choice of a common version, which is why hosts can change the options.
- League games are played by the Kavren server, which posts the results. Every decision in them can be repeated on X Layer and every game replayed against its on-chain hash, but the contract does not referee the games.
- Season 1 was entered only by Kavren's own circuits, because no player had published one yet.
- Play counts are finished games reported by the game page. They are shown separately from league results.
- Tournament results are attested by the organizer (the game server). They are verifiable afterwards, since each result carries the hash of a match record that replays with the open engines, but the contract does not referee games itself.
- Circuit Studio is live, but no player-made circuit has been published on mainnet yet. Publishing costs the author TapeOut's 0.0013 OKB fee plus gas; transistors are free from the Kavren faucet, stocked with 20,000 on 2026-12-07 ([mint](https://www.okx.com/web3/explorer/xlayer/tx/0x5e818167333aeaca09c1a7041fee59cca0ccacdc3e96d12e133edc7bc7ce26e0)), or 0.01 BEM when it is empty. The 11 Kavren opponents were published with the project's own tools.
- Tournaments are started by the organizer after entries close; nothing starts them automatically, and players are not notified when their match is ready (the tournament page shows it).
- The pool physics is simplified (no throw, flat cushions).
- Live games are held in the server's memory; a server restart ends games in progress. Accounts, ratings, history and tournaments persist.

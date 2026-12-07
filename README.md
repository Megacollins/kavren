# Kavren

**Pool, chess, checkers and Ludo, against friends, players worldwide, and opponents whose every decision is a circuit on X Layer.**

**Play:** https://kavren-alpha.vercel.app/home · free, no wallet needed to play

**Watch the demo (2:33):** https://youtu.be/4odJuOAau7M · **X:** [@playkavren](https://x.com/playkavren)

Kavren is a multi-game platform. Alongside human opponents it offers **circuit opponents**: computer players whose decision logic is a NAND-gate circuit taped out with [TapeOut](https://github.com/TapeOutProtocol) on X Layer. For every move, the game lists the legal options, the circuit scores each one through `eval()` on X Layer, and the best-scored option is played. Anyone can re-run the circuit and get the same answer. Tournaments record entries, every result and the champion in a contract on X Layer.

See [HACKATHON.md](HACKATHON.md) for the submission write-up and every on-chain address.

## What you can do

| | |
|---|---|
| **Four games** | 8-ball pool on a 3D table (deterministic physics, spin, full 8-ball rules), chess (full FIDE rules, clocks), checkers (English 8×8 or Nigerian Draft 10×10), Ludo (Classic or two-dice Naija, 2-4 players) |
| **Regional rules** | Players pick the ruleset they know, with its own rules sheet, matchmaking and ratings. Hosts can set options in private rooms |
| **Circuit opponents** | Aggressor and Guardian for chess; Aggressor, Guardian and Balanced for checkers, Ludo and pool: 11 circuits on the Kavren processor. A panel shows every option the circuit rated, the scores, and where they were computed |
| **Online play** | Guest accounts (a name, nothing else), rated quick match with Elo, private rooms by link or code, clocks, reconnects |
| **Circuit League** | Weekly double round robins between published circuits, one per game. Every decision is an `eval()` on X Layer, every result and champion is recorded by the `KavrenLeague` contract, every game has a replay with a Verify button, and the champion is one click away as an opponent |
| **Tournaments** | Single-elimination brackets on X Layer: gasless entry by wallet signature, bracket seed committed before entries and revealed at start, every result posted with a hash of the full match record |
| **Circuit Studio and Gallery** | Tune a template's weights, test it against the original in the browser, review, and publish it to X Layer from your own wallet. The gallery lists every circuit with search, sort, specs and explorer links, and any circuit can be remixed |
| **Circuit pages and leaderboard** | Each circuit has its owner, play count, league record and recent decisions. Rankings cover player Elo per game and the circuits |
| **Profiles and replays** | Public player pages with ratings and match history, and a replay viewer that rebuilds any finished online match from its seed and moves |
| **Verifiable** | Online matches commit to their random seed (sha256) at the start and reveal it at the end; every game replays from its move list with the open engines, in the browser at `/replay/<match id>` |

## How a circuit opponent decides

1. The game engine lists every legal move (`packages/engine`).
2. Each move becomes 8 feature bits, e.g. *captures*, *gives check*, *leaves a piece hanging*, *lands on a safe square* (`packages/circuits/src/strategy.ts`).
3. A personality is 8 weights. `packages/circuits/src/compiler.ts` compiles them into a NAND adder tree in the TAP-02 netlist format, which is taped out on the Kavren processor.
4. The browser calls the circuit's `eval()` on X Layer for all candidates in one Multicall3 call, checks the answer against a local evaluation of the same netlist, and plays the highest score. Ties are broken by the match seed.

Features describe the position the way a player reads it. They never peek at the result, so the circuit chooses, not an oracle.

## Repository

| Path | What it is |
|---|---|
| `apps/web` | Next.js 16 site and game client (React Three Fiber for pool) |
| `apps/server` | Game server: Socket.IO, authoritative play, accounts, Elo, tournaments (Postgres) |
| `packages/engine` | Deterministic rules for all four games, plus the pool physics. Replayable from `(game, config, seed, actions)` |
| `packages/circuits` | TAP-02 netlist evaluator, weights-to-NAND compiler, strategies, TapeOut ABIs and addresses |
| `contracts` | `KavrenTournaments.sol`, `KavrenLeague.sol` (Foundry) |
| `tools/publish`, `tools/tournaments`, `tools/league` | Wallet-signed circuit publishing, contract deploys |
| `poc` | Phase-1 proof of concept and its on-chain records |
| `docs/DEPLOY.md` | Hosting layout and how to move the game server |

## Run it locally

Requires Node 24+ (26 used in development) and Foundry. The league and tournament server tests use the compiled contracts, so build them before `npm test`.

```
npm install
cd contracts && forge build    # compiles the contracts the server tests use
cd ..
npm test                       # engine, circuits and server tests
npm run dev -w @kavren/web     # http://localhost:3240
node apps/server/src/index.ts  # game server on :3241 (PGlite database in ./data)
cd contracts && forge test
```

The web app expects the game server at `NEXT_PUBLIC_GAME_SERVER` (default `http://localhost:3241`). Tournaments need `TOURNAMENTS_ADDRESS`, `ORGANIZER_KEY` and `ADMIN_TOKEN` for the server (see `docs/DEPLOY.md`); without them the server runs everything else.

## Tests

- `packages/engine`: 81 tests (rules, draws, captures, dice, pool physics and 8-ball rules, Nigerian Draft against an independent move generator, Naija Ludo under every mix of options, exact replay)
- `packages/circuits`: 30 tests (TAP-02 conformance vectors, compiler exactness on every input, every personality plays full games, published weights unchanged)
- `apps/server`: 18 tests, including a full tournament and a full league season against a local chain running the real contracts
- `contracts`: 16 Foundry tests

## Credits

- TAP-02 evaluator ported from the reference implementation in [TapeOutProtocol/TAPs](https://github.com/TapeOutProtocol/TAPs) (spec CC0, code MIT).
- TapeOut ABI fragments follow [NetLayerLabs/Cerebr](https://github.com/NetLayerLabs/Cerebr) `sdk/src/tapeout` (MIT).
- Chess rules by [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause). Chess pieces, board art and the logo are Kavren's own.

## License

[MIT](LICENSE). Third-party code keeps its own license, as listed under Credits.

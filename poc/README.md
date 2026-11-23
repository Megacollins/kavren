# Kavren Phase 1: TapeOut proof of concept

A chess opponent whose every move is chosen by a circuit taped out on TapeOut (X Layer, chain 196).

**Status (2026-11-23): live on X Layer mainnet.** Published with the owner's browser wallet through `signer/` (`node scripts/serve-signer.ts`), then verified read-only with `node scripts/mainnet-verify.ts`.

| | Address / id |
|---|---|
| Kavren processor (circuits, ERC-721) | [`0x78e0e9f8898161792b34118c966a5674c3960f49`](https://www.okx.com/web3/explorer/xlayer/address/0x78e0e9f8898161792b34118c966a5674c3960f49) |
| Kavren transistors (ERC-1155) | [`0xcbc0cedc1804a4949cec62106845f15148c20457`](https://www.okx.com/web3/explorer/xlayer/address/0xcbc0cedc1804a4949cec62106845f15148c20457) |
| Terms | KVRN, supply 10,000,000, mint price 0 BEM |
| Circuit #1 | Aggressor, 239 NAND, 8 in, 6 out |
| Circuit #2 | Guardian, 252 NAND, 8 in, 6 out |
| createCPU tx | [`0x3ae00ceb…4f94`](https://www.okx.com/web3/explorer/xlayer/tx/0x3ae00ceb8565a73d5f021f9f5c71905d15db076fe5c57df12543277405ea4f94), block 76,685,421 |
| tapeout #1 / #2 | [`0xfb3d8d8f…68c5`](https://www.okx.com/web3/explorer/xlayer/tx/0xfb3d8d8f87524722e08ddba19067dde0f5a53ee4200817e6b412d0e8496b68c5) / [`0xbafa89cb…1187`](https://www.okx.com/web3/explorer/xlayer/tx/0xbafa89cb19bb89d0df9cb303c9cc3d4cbb00920aa6f9061d3ad96fbfd8611187) |

Mainnet verification (read only):

| Check | Result |
|---|---|
| Processor registered with the factory | yes |
| On-chain netlists equal the compiler's bytes | both circuits |
| `eval()` equals the weighted sum on all 256 inputs | both circuits |
| 20-ply game chosen by mainnet `eval()` | 20/20 moves; the local evaluator agreed on every move |
| Latency per move, all candidates in one multicall | median 992 ms (485–1,453 ms) |

The full record is in `out/mainnet.json` and the game in `out/mainnet-game.json`.

## How a circuit decides

1. chess.js lists the legal moves, in a fixed order (by UCI string).
2. `src/chess.ts` turns each candidate into 8 feature bits: capture, good trade, check, hangs, promotion, center, develop, mate.
3. The circuit scores each candidate by `eval()` on chain. All candidates go in one Multicall3 round trip.
4. The highest score wins. Ties are broken by `sha256(seed:ply)`, so a decision can be replayed from the log alone.

A personality is a set of feature weights. `src/compiler.ts` compiles those weights into a NAND adder tree in the TAP-02 netlist format. Aggressor and Guardian compile to different netlists: 239 and 252 NAND gates.

If the chain call fails or takes longer than 4 s, the client evaluates the **same netlist bytes it read from chain** with a TypeScript port of the TAP-02 reference evaluator. That decision is labelled `local-fallback`.

## Results

| Check | Result |
|---|---|
| TAP-02 conformance vectors (`test/netlist.test.ts`) | 14/14 |
| Compiler exactness: every input, 2 personalities plus 40 random weight sets | 256/256 each |
| Fork: createCPU → mint → tapeout ×2 → netlist read back byte for byte → `ownerOf` → `circuitInfo` | all PASS (`out/fork-poc.json`) |
| Fork: on-chain `eval` against local evaluator, all 256 inputs, both circuits | 0 mismatches |
| Fork: 20-ply game, Aggressor vs Guardian, every move chosen on chain | 20/20 from chain, local == chain, replay re-verified (`out/fork-game.json`) |
| Mainnet script rehearsed on the fork with exactly 0.11 BEM | PASS (`out/rehearsal.json`) |
| Public RPC latency: 30 evals of a 590-gate mainnet circuit in one multicall | median 1.33 s, min 0.99 s, max 2.83 s |

Measured gas on the fork:

| Step | Gas |
|---|---|
| createCPU | 754k |
| mint 491 NAND | 171k |
| tapeout, 239 gates | 918k |
| tapeout, 252 gates | 915k |

## Costs and integration facts that changed since October (verified 2026-11-23)

- The factory implementation was upgraded to `0x336e…ae2a`. `createCPU` and transistor `mint` are now **non-payable** and charge their fees in **BEM** (`0x60e6…3952`, 8 decimals, a LayerZero OFT) through `transferFrom`. Approve first.
  - `createCPU`: deployFee **0.1 BEM**.
  - `mint`: `amount × mintPrice` (in BEM base units) plus **0.01 BEM** per call.
- `tapeout` still costs **0.0013 OKB** per circuit. The circuit implementation is frozen: the beacons have had no owner since 2026-10-22.
- BEM costs about $9.10–9.40. It can be bought directly on X Layer through the Uniswap v3 BEM/WOKB 1% pool `0x2ccf8aa17f5df9fb5d51c9de12135a913ff29f7a` (about $44k liquidity; tokens and fee checked on chain 2026-11-23). It can also be bought on BNB Chain (`0x5ce0…695a`) and moved over with TapeOut's BEM bridge.
- Anvil's dev account #0 has an EIP-7702 delegation on X Layer, so ERC-1155 mints to it revert. The scripts use fresh keys.
- The factory is still upgradeable and not sealed, so read fees live before every publish.

## Run

```
npm install
npm test
anvil --fork-url https://rpc.xlayer.tech --port 8561 --chain-id 196 --auto-impersonate
node scripts/fork-poc.ts
node scripts/fork-game.ts
node scripts/mainnet-latency.ts
node scripts/mainnet-publish.ts                 # preflight, sends nothing
node scripts/mainnet-publish.ts --broadcast     # mainnet; needs KAVREN_DEPLOYER_KEY in poc/.env
```

## Known limits of the PoC

- The features are coarse. In the fork game, Aggressor played `Qg4+` and lost its queen, because "gives check" (+7) outweighs "hangs" (−4) and the feature does not distinguish a queen from a pawn. Phase 4 adds value-aware features before the real personalities go on chain.
- Only chess is covered so far. Checkers, Ludo and pool use the same candidates → features → circuit pipeline.

## Credits

`src/netlist.ts` ports the TAP-02 reference implementation (TapeOutProtocol/TAPs, MIT). The ABI fragments follow NetLayerLabs/Cerebr `sdk/src/tapeout` (MIT).

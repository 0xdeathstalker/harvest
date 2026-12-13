# 008 — Wrapped SOL swaps and the realised PnL figure

- **Status:** in-progress
- **Owner:** agent
- **Why:** two money bugs found while testing plan 005, both confirmed live on 2026-12-13 with the test wallet `5g1m…dn8E`.
  1. **Selling wrapped SOL spends the wrong asset.** The SOL row is the wrapped SOL (WSOL) balance, but Jupiter's default (`wrapAndUnwrapSol: true`) pays with native SOL.
     - Selling 25% of 19,311 WSOL fails its simulation (`custom program error: 0x1`), because the wallet has only 1,032 native SOL.
     - Selling 0.25% passes simulation, and would spend **native SOL** while the WSOL position stays put.
     - With `wrapAndUnwrapSol: false`, both sizes pass simulation.
  2. **"Realised PnL" counts tokens received by transfer as pure profit.** When a wallet sold more than it bought, CoinGecko treats the extra as having cost nothing.
     - USDT: bought 1.95M, sold 6.44M, "realised" +$4,485,812. The unbought 4,485,417 USDT accounts for almost all of it.
     - Of the +$15,009,222 total, $8.29M is stablecoins and $5.99M is non-stablecoins sold beyond what was bought.
     - The card shows this as fact, which breaks CLAUDE.md non-negotiable 6.
- **Fix:**
  1. Send `wrapAndUnwrapSol: false` when the token being sold is WSOL.
  2. Realised PnL = sum over non-stablecoins of `min(bought, sold) × (average sell − average buy)`. This equals CoinGecko's own figure for tokens where sold ≤ bought (checked on cbBTC and SOL). For the test wallet it gives about +$873,977.
- **Out of scope:**
  - Estimating a cost for transferred-in tokens.
  - Limiting realised PnL to the 2026 tax year. The card stays labelled "all-time".
  - Any change to loss maths (plan 007) or to the record and CSV (plan 003).

## Phases

### Phase 1 — sell wrapped SOL from the wrapped balance (about 30m)
- [x] `src/swap.ts`: add a small pure function that builds the Jupiter `/swap` request body, with `wrapAndUnwrapSol: false` when `quote.inputMint` is WSOL. Every other input keeps today's behaviour, so swaps into SOL still deliver native SOL. `buildSwapTx` uses it.
- [x] Reuse the `WSOL` constant from `src/record.ts`.
- [x] `test/swap.test.ts`: one test: WSOL input gives `false`; another token into WSOL gives `true`.
- **Done when:**
  - `npm test` passes
  - `POST /api/swap-tx` for 25% of the test wallet's WSOL returns a transaction (today: 502)
  - simulating that transaction on mainnet shows the WSOL account falling by the sold amount, and native SOL falling only by fees and rent
  - a Pnut swap still builds

### Phase 2 — realised PnL without made-up profit (about 45m)
- [x] `src/coingecko.ts`: `TokenPnl` gains the bought and sold amounts and the average sell price. `walletPnl` stops returning CoinGecko's wallet total.
- [x] `src/harvest.ts`: pure `realisedPnl(pnl, stables)` returning the total and the number of tokens where sold exceeds bought by more than 1%. A token missing either average price contributes nothing, because it has no matched buy and sell.
- [x] `findLosers`: pass stablecoins by mint (`stablecoinIds` with `solanaMintById`), because PnL rows have no CoinGecko coin id.
- [x] API: `realizedPnlUsd` keeps its name with the corrected value; add `realizedPartial` (the count).
- [x] `web/src/lib/api.ts` and `summary-stats.tsx`: when the count is above 0, the caption reads "Bought and sold amounts only. N tokens had sales of transferred-in tokens, which are left out." Otherwise "Per CoinGecko average prices".
- [x] `test/harvest.test.ts`: cases for sold ≤ bought, sold > bought (excess ignored), stablecoin excluded, never sold.
- **Done when:**
  - `npm test` and `npm run typecheck` pass
  - the test wallet shows about +$874k instead of +$15.0M, and cbBTC's contribution equals CoinGecko's `realized_pnl_usd`
  - the caption fits its card at 1440px and 390px

### Phase 3 — native SOL as a position (about 1.5h, optional, cut first)
CoinGecko lists native SOL as its own balance (address `1111…1111`, 32 ones), but PnL only has a WSOL row, so **native SOL never appears as a loss**. That's how most ordinary wallets hold SOL.
- [ ] `pickLosers`: price native SOL against the WSOL row's average buy, and base the "Partial basis" flag on native + wrapped together.
- [ ] Label the two rows "SOL" and "Wrapped SOL".
- [ ] Quote and build: use the WSOL mint for Jupiter and CoinGecko lookups, and carry a native/wrapped choice through to phase 1's function.
- [ ] Keep a SOL reserve for fees and token account rent, so selling 100% can't strand the wallet. Show the reserve in the drawer.
- [ ] Tests for the average-buy mapping, the combined flag and the reserve.
- **Done when:** the test wallet shows both rows, and a 100% native SOL swap passes simulation with the reserve left over.

### Phase 4 — docs and screenshots (about 20m)
- [x] `docs/project-context.md`, "Verified API facts": the Jupiter wrap setting, the native and wrapped SOL balance rows, and how CoinGecko's realised PnL treats unbought tokens.
- [x] README: how realised PnL is measured.
- [x] Retake `02-summary.png` and `07-mobile.png`, which show the old +$15.0M figure, plus any other screenshot that changed.
- **Done when:** no file in `docs/screenshots/` shows the old figure.

## Risks / open questions
- **Include phase 3?** It makes the app useful to far more wallets, but adds money-path code two days before the deadline. Recommendation: do phases 1, 2 and 4 now, and phase 3 only once a real-wallet swap (plan 006 phase 4) and the deployment (plan 004) are done.
- **The corrected figure is still an estimate.** It relies on CoinGecko's average prices and covers all time, not one tax year.
- **Simulation isn't signing.** Phase 1 is proven by simulation only; a real WSOL swap stays untested unless the user's wallet holds WSOL.

## Log
- 2026-12-13: drafted. Causes confirmed with read-only calls to the CoinGecko balances and PnL endpoints, Solana RPC balances, and four Jupiter builds (25% and 0.25%, wrap on and off). Nothing was signed or sent.
- 2026-12-13: approved by the user: phases 1, 2 and 4 now; phase 3 held until the real-wallet swap and the deployment are done.
- 2026-12-13: phase 1 done. `npm test` 18 pass, typecheck clean. `/api/swap-tx` for 25% of the test wallet's WSOL into MEW now builds (was 502). Mainnet simulation, nothing signed: err null, WSOL account down by exactly the quoted 5,845.818314173, native SOL down 0.000005 (the fee). Pnut into MEW still builds and simulates the same way.
- 2026-12-13: phase 2 done. `npm test` 19 pass, typecheck and build clean. Live test wallet: realised +$864,191.70 (CoinGecko's total was +$15.0M; the plan's +$874k was measured earlier, and the wallet keeps trading), 25 tokens flagged. cbBTC (345,424.72) and SOL (287,107.69) equal CoinGecko's own figures to the cent. `/api/fill` still prices cost basis as before. Caption fits at 1440px and 390px, console clean. Differences from the plan: `netBought` was replaced by `bought` and `sold` instead of kept alongside them, and the caption was shortened to fit the card.
- 2026-12-13: phase 4 done. project-context (three verified facts), README and CLAUDE.md updated; `02-summary.png` and `07-mobile.png` retaken. The other five screenshots never showed the realised figure. Phase 3 stays open, held as agreed.

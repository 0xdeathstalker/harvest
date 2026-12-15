# 014 — Price every swap in the wallet's history

- **Status:** in-progress
- **Owner:** agent
- **Priority:** 2 of 5. It's the foundation for the gains report (015), and most of its parts already exist.
- **Why:** today Harvest prices only the swaps it makes, plus any the user adds one at a time by signature. A tax report needs every swap in the tax year: each one is a disposal of one token and an acquisition of another.
- **Purpose:** for a wallet and a tax year, list every swap with what was sold and received, the exact time, and a CoinGecko price for both sides at that time, in the user's currency (013).
- **Edge:** general tax tools often can't price long-tail Solana tokens and leave them at zero or "missing price". Harvest prices both sides from the token's own most-traded pool, at the minute of the swap, and shows where each price came from. Each swap with no price is listed, never guessed.
- **Out of scope:**
  - Transfers, airdrops, staking and LP moves as taxable events. Transfers are only needed to explain cost (015); LP moves are plan 017.
  - Other chains (016).
  - Matching sales to purchases (015).

## What already exists
- `src/record.ts`: `balanceDeltas`, `detectSwapMints` and `fillFromTx` turn any parsed Solana transaction into "sold X, received Y". They work for any DEX, because they read balance changes, not program instructions (fixed in plan 012).
- `priceAt` plus `minuteCandlesBefore`: CoinGecko 1-minute price just before a swap, null when over an hour old.
- `cgGet` with a disk cache and 429 retries; `rpc` and `getTransaction` in `src/solana.ts`.
- The CSV writer in `web/src/lib/csv.ts`.

## Facts this plan relies on (checked 15 Dec 2026)
- `GET /onchain/networks/solana/wallets/{address}/trades?from&to&cursor` (Analyst plan) lists a wallet's DEX trades, priced at trade time: `price_from_in_usd`, `price_to_in_usd`, `volume_in_usd`, `is_anomalous`, `pool_address`, `pool_dex`, `tx_hash`, `block_timestamp`.
  - **A routed swap is several rows.** The user's WIF → PENGU harvest came back as two rows with the same `tx_hash`: WIF → SOL on Orca, then SOL → PENGU on Meteora. They must be joined into one swap.
  - `from` and `to` must be sent together, at most 30 days apart; the result is paged with `cursor`, 100 rows a page.
  - **History is short.** For both test wallets, nothing came back before mid-November 2026, although both traded earlier in the year (CoinGecko PnL lists 90 tokens for `FYJh…jVq8`). Older swaps need the Solana RPC.
  - Volume can be huge: `5g1m…dn8E` had over 4,000 trades in a single day.
- `GET /onchain/networks/solana/wallets/{address}/transfers` lists token transfers with direction, but not native SOL.
- Solana RPC `getSignaturesForAddress` pages backwards through a wallet's transactions; `getTransaction` returns each one.

## Phases

### Phase 1 — one swap model, two sources
- [x] `src/history.ts` (new): type `Swap = { signature, time, sold, received, source, anomalous }`, each side `{ mint, amount, priceUsd }`. `swapFromTx` gives the RPC side in the same shape, through `detectSwapMints` and `fillFromTx`.
- [x] Pure `joinTradeRows(rows)`: groups CoinGecko trade rows by `tx_hash` and nets each token, so routed swaps through SOL or USDC become one swap. The sold and received legs are ranked by USD value so routing dust never wins; anything that doesn't net to one out and one in is returned as skipped.
- [x] `test/history.test.ts`, using the user's real trade rows as a fixture (`test/fixtures/trades-3W1o.json`): the two-row harvest becomes WIF 0.327173 → PENGU 11.567132.
- **Done when:** the fixture test passes, and the two sources agree on the user's three real transactions (two swaps and the SOL transfer that funded the wallet).

### Phase 2 — recent swaps from CoinGecko
- [ ] Fetch the tax year in 30-day windows, following `cursor` to the end, from newest to oldest. Stop at the first window before CoinGecko's history begins.
- [ ] Use CoinGecko's own trade-time USD prices; keep `is_anomalous` rows but flag them.
- [ ] Limit pages per request, and return partial results with a "continue" cursor, so a busy wallet can't run past Vercel's 60-second function limit.
- [ ] Cache finished windows: past trades don't change.
- **Done when:** `FYJh…jVq8` returns all its swaps since CoinGecko's history begins, and the two known past swaps (MPLX, VINE) appear with the same amounts `/api/fill` gives.

### Phase 3 — older swaps from the Solana RPC
- [ ] Page `getSignaturesForAddress` back to 1 January of the tax year, skipping signatures already covered by phase 2.
- [ ] Run each transaction through `detectSwapMints` and `fillFromTx`. Skip anything that isn't a one-in, one-out swap, and list it as "not a swap" so nothing silently disappears.
- [ ] Price both sides with `priceAt` on 1-minute candles from each token's most-traded pool (the pool rule from plan 001).
- [ ] Keep RPC use within the Helius plan's limits: batch requests, and stop with a resumable cursor.
- **Done when:** for `FYJh…jVq8`, the swap count per token roughly matches the buy and sell counts in CoinGecko PnL, and every difference is listed with a reason.

### Phase 4 — the history screen and export
- [ ] `GET /api/history?wallet=&year=&cursor=`, streaming progress.
- [ ] A "Swap history" tab on the wallet page (shadcn `Tabs`, `Table`, `Progress`), with a filter by token and a count of unpriced swaps.
- [ ] CSV: one row per swap with both prices, their source (CoinGecko trade or 1-minute candle), the currency from 013, and a note for missing prices.
- **Done when:** the user's wallet shows its three real swaps, and the CSV opens in a spreadsheet with correct numbers and no formula warnings.

### Phase 5 — checks
- [ ] Spot-check 20 random swaps from a large wallet against Solscan by hand, and record the results here.
- [ ] `docs/project-context.md`: the wallet trades facts above.
- **Done when:** the spot-check finds no amount or time differences, and price differences are explained.

## Risks / open questions
- CoinGecko's trade history length isn't documented. It might grow over time, or be a fixed window. Phase 2 should measure it, not assume it.
- Very active wallets (bots) have tens of thousands of swaps a year. Set a clear cap and say so, rather than timing out.
- Tokens with no CoinGecko pool get no price. They're listed, never estimated.

## Log
- 2026-12-15: drafted. Wallet trades, transfers and history depth checked live on three wallets.
- 2026-12-15: approved. Measured before building: CoinGecko wallet trades start at about 17 Nov 2026 20:00 UTC for both test wallets (27.5 days before the check), so it isn't yet clear whether that's a fixed start or a rolling window; the code will treat the later of the two as the boundary. `per_page` goes up to 300; anomalous trades are left out unless `include_anomalous=true`. Both test wallets make 1,000+ transactions every few hours, so the RPC fallback needs hard caps. The user's wallet has three transactions: the SOL transfer that funded it, the WIF buy and the harvest. The Helius RPC accepts batched requests.
- 2026-12-15: phase 1 done. `npm test` 27/27. Live: over the user's three transactions, `swapFromTx` (RPC) and `joinTradeRows` (CoinGecko) give identical sides, amounts and times for both swaps; the transfer is not a swap on either side.

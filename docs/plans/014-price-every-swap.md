# 014 — Price every swap in the wallet's history

- **Status:** done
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
- [x] Fetch the tax year in 30-day windows, following `cursor` to the end, from newest to oldest, down to CoinGecko's history boundary (`coingeckoFrom`: the later of 17 Nov 2026 20:00 UTC and 27 days ago). A transaction whose rows straddle two pages is carried to the next call, never recorded half (tested).
- [x] Use CoinGecko's own trade-time USD prices; ask for anomalous rows too (`include_anomalous=true`, otherwise a hop could be missing) and flag them.
- [x] Limit pages per request (8 × 300 trades), and return partial results with a "continue" cursor, so a busy wallet can't run past Vercel's 60-second function limit. A whole history stops after 60 pages with a note saying where.
- [x] Cache finished windows for a day; the current window for a minute.
- **Done when:** the user's wallet returns its two swaps, and for a busy wallet (`FYJh…jVq8`) a random sample of swaps matches the RPC reading of the same transactions. **Changed:** the original check named two past swaps (MPLX, VINE) whose signatures weren't recorded, so it couldn't be run.
- [x] **Found and fixed while checking:** `detectSwapMints` (`src/record.ts`) rejected token-for-token swaps where the wallet also paid a small SOL tip on top of the fee, which bots and fast routes do. One token out and one in is now the swap; the SOL change beside it is a tip. Only transactions it used to reject are affected, so earlier records don't change.

### Phase 3 — older swaps from the Solana RPC
- [x] Page `getSignaturesForAddress` back to 1 January of the tax year, skipping signatures already covered by phase 2 and failed transactions (`pickSignatures`, pure and tested).
- [x] Run each transaction through `detectSwapMints` and `fillFromTx` (`swapFromTx`). Anything that isn't a one-in, one-out swap is returned in `skipped`, so nothing silently disappears.
- [x] Price both sides with `priceAt` on 1-minute candles from each token's most-traded pool (the pool rule from plan 001).
- [x] Keep RPC use within the Helius plan's limits: batches of 20 (`rpcBatch`, which backs off on 429), 40 transactions per call, a resumable cursor, and a stop with a note after 20,000 signatures.
- [x] **Found and fixed:** Solana now has version 1 transactions, and asking for at most version 0 makes the RPC refuse them. `getTransaction` (also used by `/api/fill`) and the history now ask for version 1; they parse the same way.
- **Done when:** for a wallet with swaps before CoinGecko's history (**changed** from `FYJh…jVq8`, a bot with 1,000+ transactions every few hours, which only reaches the cap), the swap count per token roughly matches the buy and sell counts in CoinGecko PnL, and every difference is listed with a reason.

### Phase 4 — the history screen and export
- [x] `GET /api/history?wallet=&year=&currency=&cursor=`: one bounded step per request; the client follows `next` and shows progress. **Changed:** no streaming; a validated opaque cursor (`decodeCursor`, tested) works within Vercel's request model. Each swap carries token symbols (`/onchain/networks/solana/tokens/multi`, 30 per call) and the USD rate to the chosen currency at its time (`usdRates`: hourly BTC prices in cached 30-day blocks).
- [x] A "Swap history" tab on the wallet page (shadcn `Tabs`, added, plus `Table` and `Progress`), with a filter by token, a count of unpriced swaps and of other transactions, a Stop button, and the newest 200 rows on screen. The panel stays mounted, so switching tabs keeps a loaded history. Loading starts on a click, because a long history costs many API calls.
- [x] CSV (`historyRows` in `web/src/lib/history.ts`, tested): one row per swap with both prices, values in USD and in the currency from 013, the rate, the price source and notes; then one row per transaction that wasn't a swap.
- **Done when:** the user's wallet shows its swaps (two; its third transaction is the funding transfer), and the CSV has correct numbers, the same number of columns on every row and no cells a spreadsheet would run as a formula.

### Phase 5 — checks
- [x] Spot-check 20 random swaps from a large wallet against the chain, and record the results here. **Changed:** against the RPC's reading of each transaction, not Solscan in a browser; both read the same chain data.
- [x] `docs/project-context.md`: the wallet trades and RPC facts. README and CLAUDE.md describe the history.
- **Done when:** the spot-check finds no amount or time differences, and price differences are explained.
- [x] **Found and fixed while checking:** phase 2's tip rule read a token sold for SOL, with 0.000082 USDC of route dust left over, as a sale *for the dust*. That's wrong, and `/api/fill` uses the same function. A tip is now only SOL paid, up to 0.01 SOL. SOL received, or a larger payment, is a real leg, and dust beside it makes the transaction "not a swap" (tested).

## Risks / open questions
- CoinGecko's trade history length isn't documented. It might grow over time, or be a fixed window. Phase 2 should measure it, not assume it.
- Very active wallets (bots) have tens of thousands of swaps a year. Set a clear cap and say so, rather than timing out.
- Tokens with no CoinGecko pool get no price. They're listed, never estimated.

## Log
- 2026-12-15: drafted. Wallet trades, transfers and history depth checked live on three wallets.
- 2026-12-15: approved. Measured before building: CoinGecko wallet trades start at about 17 Nov 2026 20:00 UTC for both test wallets (27.5 days before the check), so it isn't yet clear whether that's a fixed start or a rolling window; the code will treat the later of the two as the boundary. `per_page` goes up to 300; anomalous trades are left out unless `include_anomalous=true`. Both test wallets make 1,000+ transactions every few hours, so the RPC fallback needs hard caps. The user's wallet has three transactions: the SOL transfer that funded it, the WIF buy and the harvest. The Helius RPC accepts batched requests.
- 2026-12-15: phase 1 done. `npm test` 27/27. Live: over the user's three transactions, `swapFromTx` (RPC) and `joinTradeRows` (CoinGecko) give identical sides, amounts and times for both swaps; the transfer is not a swap on either side.
- 2026-12-15: phase 2 done. `npm test` 29/29 (new: split-page carry with a stubbed fetch; the tip case, which failed before the fix). Live: the user's wallet gives 2 swaps, nothing skipped. `FYJh…jVq8`: three calls of 8 pages took 9–11 s each and gave about 2,200 swaps per call, with no duplicates and no unpriced legs. A sample of 15 matched the RPC 0/15 before the fix: 9 were rejected as "not a swap" (tips), and SOL legs differed slightly. After it, 25 of 25 random swaps matched: token amounts exactly, SOL legs within 0.2%, because the RPC reading counts the wallet's own tips (for example 3.000183867 SOL against CoinGecko's pool amount of 3).
- 2026-12-15: phase 3 done. `npm test` 30/30. Live on `RXAL…eTwa` (a trader of MEW with 154 transactions since 18 Sep 2026), whole year in 3 calls (1 s, 12–29 s, 18–22 s): 80 swaps (25 CoinGecko, 55 RPC), 42 skipped, 2 unpriced (no candle within an hour), no duplicates. Against CoinGecko PnL's per-token counts:
  - MEW 18/4, HIGGS 2/1, STONK 4/0, AI 3/1, FIRECAT 35/11 buys/sells: identical.
  - SOL 24/58 there, 11/31 here: CoinGecko counts each hop routed through SOL; the history nets them.
  - USDT 1/2 there, 6/24 here: 30 real USDT ↔ FIRECAT swaps, each priced at about $1 per USDT; CoinGecko PnL doesn't count a stablecoin as sold when it only paid for a token, while the FIRECAT side of the same swaps matches exactly. USDC 1/9 there, 1/8 here.
  - USD1 and JUP: one sale each there, none here. No transaction in the wallet's own signatures moves either token (all 42 skipped ones are one-sided transfers), so these two are unexplained; recorded, not guessed.
  - The user's wallet: 2 swaps from CoinGecko, and the RPC stage finds nothing older (its only other transaction is the funding transfer, newer than the boundary). A cold-cache call of 60 transactions took 29 s, so calls now read 40.
- 2026-12-15: phase 4 done. `npm test` 32/32, typecheck and build clean; eslint shows only the 3 errors that were there before. Headless Chrome:
  - User's wallet in EUR at 1440px: 2 swaps in 10.9 s, WIF → PENGU at €0.03 and SOL → WIF at €0.13, both priced from CoinGecko trades at the hourly rate 0.930819. The CSV has 2 rows and the same values.
  - `RXAL…eTwa` in USD at 390px: 80 swaps, 2 without a price and 42 other transactions, in 28–40 s. Same counts as the server-side run in phase 3. CSV: 123 rows, all with 19 columns, none starting with a formula character. The page is 390px wide once the controls moved under the header and dates drop the year on phones.
  - The funding transfer of the user's wallet isn't in "other transactions": transfers are only listed for the RPC's range. CoinGecko's trade list has no transfers in it.
- 2026-12-15: phase 5 done. 20 random CoinGecko swaps from `FYJh…jVq8` (12 Dec 2026, 01:07–07:26 UTC) against the RPC: block time 20/20; sides and token amounts 19/20. The one difference was the dust bug above, now fixed. CoinGecko's trade price against the 1-minute candle before the swap (the price used for older swaps), on the sold side: median difference 0.14%, largest 0.91%. That's the price movement inside the minute, and the reason the CSV names each price's source. After the fix, 40 random swaps: 35 read as the same tokens, 5 as "not a swap" (route dust, so in the CSV's other transactions, not guessed), 0 as different tokens. `RXAL…eTwa` is unchanged at 80 swaps and 42 others. `npm test` 33/33. Plan done.
- Known limits:
  - Swaps with route dust read from the RPC (before CoinGecko's history begins) are listed as other transactions: about 1 in 8 for a bot wallet. Ranking legs by value, as `joinTradeRows` does, would recover them once prices are fetched before detection.
  - Native SOL as a position (plan 008 phase 3) is still open.

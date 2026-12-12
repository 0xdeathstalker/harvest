# 003 — Harvest record (CSV)

- **Status:** done (one manual check pending: open CSV in a spreadsheet)
- **Owner:** agent
- **Why:** a harvest is only useful at tax time if it's documented: what was sold, what was received, at what market price, against what cost basis, and the realised loss. The CSV is the takeaway artifact, and it's also the demo's closing beat.
- **Depends on:** 002 phase 3. Confirmed swaps are pushed to `window.harvests` with `{ signature, confirmedAt, loser, twin, quote }`.
- **Out of scope:**
  - filing-ready tax forms (8949 and similar)
  - cost-basis methods (FIFO/LIFO/HIFO): the cost basis is CoinGecko's average buy price, stated as such
  - storing records on a server: the CSV is built in the browser from data the server returns and is never persisted

## Principle

**Record what actually happened, not what was quoted.** Amounts come from the confirmed transaction's balance changes. Slippage means the real fill can differ from the quote.

## Phases

### Phase 1 — Actual fill from the chain (server)
- [x] `src/solana.ts`: add `getTransaction(signature)` (jsonParsed, `maxSupportedTransactionVersion: 0`).
- [x] Pure function `fillFromTx(tx, wallet, inMint, outMint)` returns `{ blockTime, inAmount, outAmount, feeSol }`. Amounts rounded to 9 decimals to drop float noise.
  - Use the wallet's pre and post token balances for the two mints.
  - Handle WSOL, meaning native SOL if either side is SOL: lamport delta plus fee.
  - Port the balance-delta logic already proven in TrueFill (`extractSwap`, rent and fee handling).
- [x] `GET /api/fill?signature=&wallet=&inMint=&outMint=`, with validated inputs. Returns 409 if the transaction isn't found yet.
- [x] Tests: `fillFromTx` with fixtures for token→token, token→SOL and SOL→token, plus a failed transaction (returns an error).
- **Done when:** the tests pass, and running against a real past swap signature from the test wallet returns amounts matching Solscan.

### Phase 2 — Market price at execution (server)
- [x] Pure function `priceAt(candles, blockTime)`: close of the last 1-minute candle that starts before the transaction's minute. Returns null if the newest candle is more than 1 hour old. Never guess.
- [x] `src/coingecko.ts`: `minuteCandleBefore(mint, ts)`, using the top pool (ranked by traders) and the `minute` OHLCV with `before_timestamp`.
- [x] Include the CoinGecko price of the sold token and of the received token in the `/api/fill` response.
- [x] Tests: `priceAt` covering the swap's own minute excluded, a gap within 1 hour (uses the last candle), and a gap over 1 hour (null).
- **Done when:** a real signature returns both prices, or null with a reason.

### Phase 3 — Record model (shared, pure)
- [x] `buildRecord(fill, prices, loser, twin, wallet)` returns these fields:
  - `date_utc` (ISO), `signature`, `wallet`
  - `sold_symbol`, `sold_mint`, `sold_amount`
  - `received_symbol`, `received_mint`, `received_amount`
  - `sold_price_usd_coingecko` and `proceeds_usd` (= sold_amount × price)
  - `avg_buy_price_usd_coingecko`, `cost_basis_usd` (= sold_amount × avg buy)
  - `realised_pnl_usd` (= proceeds − cost basis)
  - `received_value_usd`
  - `network_fee_sol`
  - `notes`: data-source caveats, e.g. "price missing: no candle within 1h"
- [x] When an input price is missing, set the dependent fields to empty strings, never 0, and add a note.
- [x] Decided: record built server-side in `src/record.ts` and returned by `/api/fill` (no mirror). Only the CSV serializer lives in the browser (`public/csv.js`), also imported by tests.
- [x] Tests: loss maths, missing-price behaviour, rounding (display only; raw values keep full precision).
- **Done when:** the tests pass, and a record from a real past swap matches a hand calculation.

### Phase 4 — CSV export (browser)
- [x] After each confirmed harvest:
  1. call `/api/fill`, retrying every 5s up to 60s on 409
  2. build the record and add it to the session list
  3. show it in a "Harvest log" table
- [x] "Download CSV" button. Name the file `harvest-<wallet-first-4>-<YYYY-MM-DD>.csv`.
- [x] CSV safety:
  - RFC 4180 quoting on every field
  - escape `"` as `""`
  - prefix values starting with `= + - @ \t \r` with `'` to block spreadsheet formula injection
- [x] Header comment lines starting with `#`:
  - "Estimate, not tax advice. Check your jurisdiction."
  - "Data by Coingecko API"
  - wallet address and generated-at time (UTC)
- [x] Test the CSV serializer: quoting, injection prefix, header lines.
- **Done when:** the downloaded file opens cleanly in Excel or Sheets, no field executes as a formula, and the numbers match the UI and Solscan. **PENDING (user):** open a downloaded CSV in Excel/Sheets once.

### Phase 5 — Records for past harvests (stretch, cut first)
- [x] "Add a past swap by transaction signature" field; `/api/fill` detects the swapped mints when `inMint`/`outMint` are omitted (`detectSwapMints`): paste any swap signature from this wallet to produce its record. This covers harvests done before page reload or outside the app.
- **Done when:** a pasted real signature yields a correct record.

## Risks / open questions
- **Cost basis:** CoinGecko's average buy price can be wrong for tokens received by transfer or airdrop. Label the column "per CoinGecko PnL". A stretch goal is an editable cost-basis field before export.
- **Very fresh transactions:** `getTransaction` returns null for a few seconds, and the minute candle may not exist yet. That's why phase 4 retries, and why the price can be marked missing.
- **Session-only records:** a page reload loses the log. Phase 5 is the recovery path. Warn the user before they close the page with unexported records (`beforeunload`).

## Log
- 2026-12-13: plan drafted.
- 2026-12-13: rewritten in more detail: actual fill from chain, execution price, record model, CSV safety, import stretch.
- 2026-12-13: implemented all phases. `npm test` 15 pass, typecheck clean. Live check: `/api/fill` on real past swap `3Rfa7z…xAsq` (test wallet) returned 1550.631964 USDT to 1550 USDC, CoinGecko minute prices 1.00047 / 1.00052, avg buy 0.99861, realised PnL +$2.89 (hand check: 1550.631964 × (1.000474 − 0.998612) = 2.887). Import by signature without mints worked. Bad signature returns 400.

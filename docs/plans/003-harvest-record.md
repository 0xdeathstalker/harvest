# 003 — Harvest record (CSV)

- **Status:** draft
- **Why:** a harvest is only useful at tax time if it's documented: what was sold, at what price, against what cost basis, and the realised loss. The CSV is the takeaway artifact.
- **Out of scope:**
  - filing-ready tax forms (8949 and similar)
  - multi-year cost-basis methods (FIFO/LIFO)
  - storing records on a server: the CSV is generated client-side and never stored

## Phases

### Phase 1 — Record model
- [ ] Pure function `buildRecord(...)` in `src/record.ts`. Fields:
  - signature, block time (UTC ISO)
  - sold mint, symbol, amount
  - received mint, symbol, amount
  - CoinGecko USD price of the sold token at execution
  - average buy price (cost basis per CoinGecko PnL)
  - proceeds USD
  - cost basis USD
  - realised loss USD
  - data source notes
- [ ] Execution price: close of the last 1-minute candle before the transaction's block time, on the most-traded pool. This is the same method already used in TrueFill.
  - If no candle exists within 1 hour, leave the price empty and mark it "no market data". Never guess.
- [ ] Test `buildRecord` with a fixture swap, and test the loss maths.
- **Done when:** the tests pass and a live confirmed swap from plan 002 produces a correct record.

### Phase 2 — Export
- [ ] Keep records in browser memory for the session, then add a "Download CSV" button.
- [ ] CSV safety:
  - quote every field
  - escape quotes
  - prefix values starting with `=`, `+`, `-` or `@` with `'` to block spreadsheet formula injection
- [ ] Header comment rows:
  - "Estimate, not tax advice"
  - "Data by Coingecko API"
  - the wallet address
  - the generated-at time
- **Done when:** the downloaded file opens cleanly in a spreadsheet and the numbers match the UI.

## Risks / open questions
- **Cost basis:** CoinGecko's average buy price may be wrong for tokens received by transfer or airdrop. Show it as "per CoinGecko PnL" and let the user edit it before export (stretch).
- **Very fresh transactions:** a minute candle may not exist yet. Retry once after 60 seconds, then mark the price missing.

## Log
- 2026-12-13: plan drafted.

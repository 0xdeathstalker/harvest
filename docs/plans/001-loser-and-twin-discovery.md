# 001 — Loser and twin discovery

- **Status:** done. Written after the fact to record what was built.
- **Why:**
  - Find a wallet's losing positions from CoinGecko data.
  - Suggest a correlated twin token for each, so the user keeps similar exposure after realising the loss.
- **Out of scope:** swapping, signing, records (plans 002 and 003).

## Phases

### Phase 1 — Scaffold
- [x] Node 22 TypeScript project with zero runtime dependencies, `.env` / `.env.example` and `.gitignore`.
- [x] `src/coingecko.ts`: a cached client, `cgGet(path, ttlSec)`, with 429 retry.
- **Done when:** `npm run typecheck` is clean.

### Phase 2 — Losers
- [x] Wallet balances (`/onchain/wallets/{a}/balances`) and PnL (`/onchain/wallets/{a}/pnl`), joined on mint.
- [x] `pickLosers`, a pure function:
  - keeps only tokens with unrealised PnL below 0
  - excludes stablecoins, using the CoinGecko `stablecoins` category
  - excludes positions worth under $1
- **Done when:** a test covers the filters, and a live wallet returns real losers.

### Phase 3 — Twins
- [x] Pick the loser's 2 most specific categories (smallest market cap), then the top coins in each category, then their Solana mints.
- [x] `returnCorrelation`, a pure function: Pearson correlation on daily log returns, consecutive days only, at least 14 overlapping days.
- [x] Liquidity floor: the twin's top pool needs at least 50 unique traders in 24h.
- **Done when:** a test covers the correlation maths. A live run gave Pnut twins moo-deng (r=0.81) and harambe-2 (r=0.76).

### Phase 4 — UI and API
- [x] `GET /api/losers` and `GET /api/twins`, with input validation.
- [x] `public/index.html`:
  - Phantom connect
  - tax-rate input
  - "Find twin" per row
  - attribution and "not tax advice" notes
- **Done when:** `/api/losers` returns 200, a bad address returns 400, and `/` serves the page.

## Log
- 2026-12-13: built and verified live (15 losers on the test wallet). 3 tests pass, typecheck clean. Commit `427b4ca`.

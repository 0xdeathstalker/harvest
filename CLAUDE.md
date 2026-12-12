# CLAUDE.md — Harvest

Read `docs/project-context.md` first. It holds the hackathon rules, the product flow, the deadline and verified API facts.

## Hard deadline

Submission closes **15 Dec 2026, 23:59 UTC**. A working end-to-end demo beats completeness. If a task risks the deadline, cut scope ("Cut first" in the context doc) and say so.

## Non-negotiables (breaking any one disqualifies the entry or harms users)

1. **No secrets in the repo.**
   - The CoinGecko key lives only in `.env` as `COINGECKO_API_KEY`.
   - `.env` must be gitignored.
   - Ship `.env.example` with placeholders only.
   - Never print, log, hard-code or commit a key.
   - Never put a key in docs, tests, screenshots or commit messages.
   - The key never reaches the browser; all CoinGecko calls go through the server.
2. **No fabricated data.**
   - Every number shown must trace back to an API response or onchain data.
   - Never interpolate missing candles.
   - Never hard-code demo results.
   - Modelled values (tax saved, correlation) are labelled as estimates and show their inputs: tax rate, sample size.
3. **Tax safety.**
   - Show "Estimate, not tax advice. Check your jurisdiction." next to every tax figure.
   - Make no wash-sale or legal claims.
4. **User funds.**
   - Never sign or send anything without an explicit user click in their own wallet.
   - Show the Jupiter quote first: amounts in and out, price impact, slippage setting.
   - Refuse swaps with price impact above a clear threshold, or tokens with mint or freeze authority flags, unless the user overrides with a visible warning.
   - The server never holds a private key.
5. **Attribution.** Show "Data by Coingecko API" wherever CoinGecko data is displayed.
6. **Sanity filters.**
   - Exclude stablecoins from loss candidates.
   - Flag implausible PnL values instead of showing them as fact.

## Engineering rules

- Keep it simple: fewest files, no speculative abstractions, no new dependency for what a few lines can do.
- **TypeScript on Node 22.18+.** Only add a frontend bundler or library if wallet signing needs it.
- **CoinGecko**
  - Use the Pro base URL `https://pro-api.coingecko.com/api/v3` with the header `x-cg-pro-api-key`, and Solana network ID `solana`.
  - Rank pools by 24h unique traders, never by `reserve_in_usd`.
- **API calls**
  - Handle 429 errors and empty responses.
  - Cache historical responses on disk in development.
  - Respect per-pool history depth.
- **Money and maths code** (PnL filtering, correlation, tax estimate, swap amounts) needs one small runnable check that fails if the logic breaks. Use Node's built-in `node:test`; no test frameworks.
- **Units**
  - Timestamps: UTC seconds internally; convert only at display.
  - Token amounts: respect decimals. Don't mix raw integer amounts with UI amounts.
- **Errors:** handle them at trust boundaries (API responses, RPC data, wallet input, Jupiter responses). Never swallow errors silently.

## Workflow

- Commit or push only when the user asks.
- Before claiming something works, run it and show the output.
- When a new API fact is verified, add it under "Verified API facts" in `docs/project-context.md` with the date. Update the doc when scope changes.
- Keep the README in line with the submission checklist.

## Commands

Node 22.18+ runs `.ts` directly (type stripping). Use only erasable TS syntax (no enums or namespaces), and write imports with `.ts` extensions.

- `npm run dev`: server at http://localhost:3000, auto-restarts on change, reads `.env`
- `npm test`: `node:test` checks for loser filtering and correlation
- `npm run typecheck`: `tsc --noEmit`

## Layout

- `src/coingecko.ts`: cached CoinGecko client (`cgGet(path, ttlSec)`) plus typed wrappers: balances, PnL, categories, pools, daily closes
- `src/harvest.ts`:
  - `pickLosers` (pure)
  - `findLosers`
  - `returnCorrelation` (pure)
  - `findTwins`
- `src/server.ts`: `GET /api/losers?wallet=` and `GET /api/twins?mint=&coinId=`; serves `public/index.html`
- `public/index.html`: UI (plain HTML and JS, Phantom connect, tax-rate input)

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
- **Server:** TypeScript on Node 22 (22.18 or later), zero runtime dependencies.
- **Web app (`web/`):** React + Vite + Tailwind with shadcn/ui (preset `b27GcrRo`, Base UI; fonts Geist + Geist Mono). Rules:
  - every UI element comes from shadcn; follow `.claude/skills/shadcn/SKILL.md`, using semantic tokens and adding variants for status colours (`success`/`warning`/`block`; `text-loss`/`text-gain`/`text-warn` for amounts)
  - dark mode is the default
  - Vite only, never Next.js
  - `@solana/web3.js` is pinned to 1.99.0 (the wallet adapter needs ^1.99; 3.x has a different API)
  - `mockups/` (gitignored, local only) is the visual reference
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

## Planning (required for large changes)

**Large changes need a plan in `docs/plans/` before any code is written.**

Large changes are:
- any new feature
- a bug fix that touches a money or maths path, or more than one file
- a migration
- adding or removing a dependency
- any change to the API or data shape
- anything expected to take more than about an hour

**Steps**
1. Write `docs/plans/NNN-short-kebab-name.md` from the template in `docs/plans/README.md`.
   - Use the next free number.
   - Include phases and checkbox subtasks.
   - Give each phase a "Done when" check that can be run.
   - Add it to the roadmap table.
2. Ask the user to approve the plan, then set its status to `approved`.
3. While working:
   - tick subtasks as they're done
   - set the status to `in-progress`, then `done`
   - add a dated log line with what was verified (test output, live results)
4. If reality differs from the plan (an API behaves differently, scope gets cut), update the plan first, then the code.
5. Reference the plan number in commit messages, e.g. `feat(002): server quote with guardrails`.

**Small changes skip the plan and are done on the go.** Small changes are:
- typos and copy
- styling tweaks
- a one-function fix with no money impact
- config values
- doc updates

When unsure, treat the change as large.

## Workflow

- Commit or push only when the user asks.
- Before claiming something works, run it and show the output.
- When a new API fact is verified, add it under "Verified API facts" in `docs/project-context.md` with the date. Update the doc when scope changes.
- Keep the README in line with the submission checklist.

## Commands

Node 22.18+ runs `.ts` directly (type stripping). Use only erasable TS syntax (no enums or namespaces), and write imports with `.ts` extensions.

- `npm run dev`: API server at http://localhost:3000, auto-restarts on change, reads `.env`
- `npm run dev:web`: web app at http://localhost:5173 with hot reload, proxies `/api` to :3000
- `npm run build`, then `npm start`: the Node server serves `web/dist` and the API on one port
- `npx vercel`: private preview; `npx vercel --prod`: the live app at https://harvest-eight-eta.vercel.app. **Ask the user before a production deploy.** Add new secret files to `.vercelignore` too: Vercel reads it instead of `.gitignore`
- `npm test`: `node:test` checks for loser filtering, correlation, quote guardrails, BigInt amounts, fills, execution price, records, CSV and URL parsing
- `npm run typecheck`: `tsc --noEmit`

## Layout

- `src/coingecko.ts`: cached CoinGecko client (`cgGet(path, ttlSec)`) plus typed wrappers: balances, PnL, categories, pools, daily closes
- `src/harvest.ts`:
  - `pickLosers` (pure)
  - `realisedPnl` (pure)
  - `findLosers`
  - `returnCorrelation` (pure)
  - `findTwins`
- `src/swap.ts`:
  - `checkQuote` (pure guardrails)
  - `amountFromPercent` (pure, BigInt)
  - `swapRequestBody` (pure; sells WSOL from the wrapped balance)
  - `quoteHarvest`
  - `buildSwapTx` (Jupiter lite API; never signs)
- `src/solana.ts`: minimal RPC, `rpcBatch` (backs off on 429), `txStatus`, `getTransaction` (reads version 1 transactions)
- `src/history.ts`: a wallet's swaps for a tax year (plan 014). `joinTradeRows`, `swapFromTx`, `pickSignatures`, `decodeCursor` are pure; `coingeckoPage` (recent, CoinGecko wallet trades) and `rpcPage` (older, RPC plus 1-minute candles) do one bounded step each; `historyPage` picks the stage
- `src/fx.ts`: `usdTo` (one time) and `usdRates` (many) from BTC-implied rates
- `src/record.ts` (all pure): `balanceDeltas`, `detectSwapMints`, `fillFromTx`, `priceAt`, `buildRecord`
- `src/server.ts`: local server, only the port and `listen`
- `api/index.ts`: the same handler as a Vercel function; `vercel.json` has the build, rewrites and time limit
- `src/app.ts`: request handler. Serves the built app from `web/dist` (path traversal blocked; on Vercel the CDN does this) and these endpoints. Responses are `no-store`, except twins, which Vercel's CDN keeps for an hour:
  - `GET /api/losers?wallet=` (Solana or EVM address)
  - `GET /api/twins?mint=&coinId=[&network=]`
  - `GET /api/quote?inputMint=&outputMint=&balanceRaw=&percent=`
  - `POST /api/swap-tx`
  - `GET /api/tx-status?signature=`
  - `GET /api/fill?signature=&wallet=[&inMint=&outMint=]`: harvest record from the confirmed tx
  - `GET /api/fx[?currency=&ts=]`: fiat currencies with live rates per USD, or the USD rate at a past time (`src/fx.ts`, BTC-implied)
  - `GET /api/history?wallet=&year=&currency=[&cursor=]`: one step of the swap history; follow `next` until null
  - `GET /api/transfers?wallets=a,b[,…]&year=`: moves between the user's own wallets (`transfersBetween`, `movesFromTx` in `src/history.ts`)
  - `GET /api/lp-moves?wallet=&year=[&before=]`: one step (50 transactions) of the year's liquidity adds and removes, priced (`lpMovesPage`); follow `next` until null
- `src/lp.ts` (pure, plan 017): `lpMoveFromTx` reads a PumpSwap or Meteora DAMM v2 add or remove from a transaction
- `web/src/lib/`:
  - `api.ts`: typed API client plus confirmation and record polling
  - `format.ts`: money, price and amount formatting
  - `csv.ts`: CSV serializer, also tested from `test/record.test.ts`
  - `history.ts`: CSV rows for the swap history, tested from `test/history.test.ts`
  - `lots.ts` (pure, plan 015): `taxEvents`, `fifo` (per wallet, with moves), `averageCost`, `totals`, the US profile (`PROFILES`), Form 8949 and detailed CSV rows; tested from `test/lots.test.ts`
  - `currency.tsx`: display currency (`useCurrency`, `useMoney`)
  - `route.ts`: `/` and `/w/<address>` over the History API (no router library). `parseRoute` is pure and tested from `test/route.test.ts`; the harvest drawer is history state on the wallet page; `holdPage` blocks Back and tab close during a swap
- `web/src/components/harvest/`: screens
  - `connect-hero`, `summary-stats`, `loser-table` (with twins), `swap-history` (its own tab; `useSwapHistory` loads once for it and the report), `tax-report` (FIFO report, exports, the user's other wallets), `lp-moves` (liquidity moves, listed for review)
  - `harvest-sheet` (quote, guardrails, signing)
  - `harvest-log`, `wallet-button`, `app-header`, `steps`
- `web/src/components/ui/`: shadcn components. Edit their variants, not their call sites, for styling.

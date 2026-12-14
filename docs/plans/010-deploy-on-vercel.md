# 010 — Deploy frontend and backend on Vercel

- **Status:** done
- **Owner:** agent (code, checks) and user (accounts, secrets, approvals)
- **Why:** the submission needs a live link. Judges may open it at any time until 22 Dec, and a free Render service sleeps after 15 idle minutes and takes about a minute to wake. On Vercel the page comes from a CDN and the backend usually starts in a second or two. The user chose Vercel on 2026-12-13.
- **Replaces:** plan 004 phase 3.
- **Time limit:** if phase 1 isn't working after 2 hours, use the fallback below.
- **Out of scope:**
  - Next.js. The frontend stays on Vite, and Vercel functions don't need a framework.
  - Any change to loss, quote, swap or signing logic.
  - A custom domain.

## How it will run

| Request | Served by |
|---|---|
| `/`, `/w/<address>`, assets | the Vite build (`web/dist`), from Vercel's CDN |
| `/api/*` | one Vercel function, `api/index.ts`, which calls the existing server code |

One project, one URL, so no CORS setup. Local development doesn't change: `npm run dev` and `npm run dev:web`.

## Phases

### Phase 1 — run on Vercel, private
- [x] `src/server.ts`: move the request handler to `src/app.ts` and export it. `server.ts` keeps only the port and `listen`.
- [x] `api/index.ts` (new): default-exports that handler.
- [x] `vercel.json` (new): install and build commands for `web/`, output folder `web/dist`, a 60 s function limit, and rewrites. `/api/*` goes to the function, and paths without a file extension go to `index.html`.
- [x] `src/coingecko.ts`: keep the cache in the system temp folder when running on Vercel, where the rest of the disk is read-only. A failed cache write must never fail the request.
- [x] `package.json`: `npm start` works without a `.env` file (already changed locally, not committed). Pin Node to a version we've tested: the current `>=22.18` would deploy on 26, and we develop on 22.
- [x] `.vercelignore` (new): keep `.env`, `mockups/`, `.cache/` and `docs/` out of the upload.
- [x] **User:** create a free Vercel account and log in from the terminal. Create a free Helius account for a Solana RPC URL.
- [x] **User:** add `COINGECKO_API_KEY` and `SOLANA_RPC_URL` in the Vercel dashboard, for Preview and Production, marked sensitive. Never paste them in chat.
- [x] First deployment. Vercel makes a project's first deployment Production, so the project requires the owner's Vercel login on every deployment until phase 3.
- **Done when:** on the locked URL
  - all six endpoints answer correctly, including 400 for bad input and a `POST /api/swap-tx` that returns an unsigned transaction
  - refreshing `/w/<address>` loads that wallet, and an unknown `/api/` path returns a JSON 404
  - `npm test`, `npm run typecheck` and the local server still pass

### Phase 2 — speed and quota
- [x] `/api/twins`: let Vercel's CDN keep successful answers for an hour. Its price data is already cached for an hour, so results are no staler than today, and one visitor's lookup then speeds up the next visitor's. Errors are never cached.
- [x] Never cache `/api/losers`, `/api/quote`, `/api/swap-tx`, `/api/tx-status` or `/api/fill`: balances, quotes and confirmations must be fresh.
- [x] `findTwins`: fetch candidate prices a few at a time instead of one by one. The ranking must not change.
- [x] Vercel firewall: one rate limit rule per IP address on `losers`, `twins`, `quote` and `fill`, starting at 60 requests a minute. `tx-status` is left out, so a limit can't interrupt a swap being confirmed. **User** publishes the rule; the free plan allows one.
- [x] The app shows a clear "Too many requests, try again in a minute" message for a 429.
- **Done when:**
  - first and repeat timings for `losers` and `twins` are logged below, with "Find twin" under 10 s on an empty cache
  - the same twins and correlations come back as before the change
  - after production is live: going over the limit returns 429, and `tx-status` still answers

### Phase 3 — go live
- [x] **Ask the user before the first production deploy**: it makes the app public.
- [x] Check that neither key appears in the browser bundle, API responses or function logs.
- [x] Run the main flow on the live URL at 1440px and 390px: landing, wallet, twins, quote, past swap by signature, CSV, Back button.
- [x] Leave it idle for an hour, then time the first page load and the first "Analyse".
- [x] README: live link and a short deploy section. CLAUDE.md: layout and commands. Tick plan 004 phase 3.
- **Done when:** someone without a Vercel login can use the live URL, and every check above is logged.

## Fallback
Render's free plan runs the existing server unchanged: a fresh clone installed, built and served pages on 2026-12-13. It needs an uptime monitor to avoid the one-minute wake-up. Phase 1's server split doesn't get in its way.

## Risks / open questions
- **TypeScript imports.** Our server imports files with `.ts` endings, and the repo uses TypeScript 7. Vercel's function builder may not accept either. If so, bundle the function into one JavaScript file during the build with Vite, which is already installed. This is the most likely blocker, so it's tested first.
- **Request body.** Vercel adds its own body parsing to Node functions. `POST /api/swap-tx` reads the raw body, so it needs a specific check. Setting `NODEJS_HELPERS=0` turns the parsing off.
- **Cache is per instance.** Files in the temp folder disappear when an instance stops and aren't shared, so some lookups will be slow again. The CDN cache in phase 2 covers the slowest one.
- **Free plan limits.** 1,000,000 function calls, 4 CPU hours and 100 GB of traffic a month. Going over pauses the app. The rate limit reduces that risk but doesn't remove it: it counts per region and per IP address.
- **Non-commercial use.** Vercel's free plan is meant for personal projects. A hackathon entry should fit, but check the terms before charging for anything.
- **Wallet extensions** may warn about a new domain. Check during the real-wallet swap (plan 006 phase 4).

## Log
- 2026-12-13: drafted. Checked in Vercel's docs the same day: functions in a root `api/` folder without a framework, standard Node request and response objects, read-only disk except `/tmp`, 300 s limit on the free plan, Node 22/24/26, one free rate limit rule with a window of 10 s to 10 min.
- 2026-12-13: local timings with an empty cache: `losers` 5.3 s, then 0.6 s; `twins` 6.8 s, 22.5 s and 7.8 s for three tokens in a row, then under 0.1 s each. This is why phase 2 exists.
- 2026-12-13: approved by the user; phase durations removed at their request.
- 2026-12-13: phase 1 done. Deployed to https://harvest-eight-eta.vercel.app, locked behind the owner's Vercel login (a visitor without it is redirected to Vercel). Vercel compiled the `.ts` imports without changes, and the raw body for `swap-tx` arrives intact, so neither workaround was needed. On the deployed URL:
  - `losers` 200 (37 positions, 2.0 s, then 0.5 s), `twins` 200 (10.0 s on an empty cache, then 0.4 s), `quote`, `swap-tx` (unsigned transaction), `tx-status` and `fill` 200
  - bad address and bad JSON 400, unknown `/api/` path 404 as JSON, `/w/<address>` 200 HTML, missing asset 404
  - the build log shows a harmless type-check message about `@types/node`; `npm run typecheck` passes
  - locally: `npm test` 21 pass, every endpoint passes on `src/server.ts`
- 2026-12-13: phase 2 code done. `npm test` 21 pass, typecheck clean.
  - "Find twin" for Fartcoin on a fresh Vercel deployment: 3.1 s, down from 10.0 s, then 0.5 s from the CDN. `losers`: 1.5 s, then 0.8 s.
  - old and new `findTwins` gave identical twins, order and correlations for 8 tokens on the same cached data. Locally on an empty cache they took 4.2–10.9 s; the slowest two went slightly over the 10 s goal.
  - response headers: repeat `twins` calls are CDN hits; `losers`, `quote` and a 400 from `twins` are never cached
  - a 429 shows "Too many requests. Try again in a minute." with a Retry button (headless Chrome, stubbed response)
  - the rate limit rule is staged in Vercel's firewall but not published, so its live check moves to phase 3
- 2026-12-13: phase 3: live at https://harvest-eight-eta.vercel.app after the user approved it. Previews and per-deployment URLs still need the owner's login.
  - rate limit published: of 80 quick requests, 60 were answered and 20 got a 429; `tx-status` and the page kept working, and requests worked again after a minute. It was published a few minutes after the site became public, because the first publish attempt failed and the remaining steps ran anyway.
  - headless Chrome on the live URL at 1440px and 390px: landing, wallet, twins, quote, Back, past swap by signature, CSV and refresh all work, with no console or network errors and no sideways scroll
  - neither key appears in the browser bundle, API responses, function error logs or git history
  - still open: timing after an idle hour; signing with a real wallet (plan 006 phase 4)
- 2026-12-14: idle test: after an hour without requests from us, the first page load took 1.0 s and the first "Analyse" 1.8 s; right after that, 0.4 s and 0.5 s. Visits by anyone else during that hour weren't ruled out. Plan done; signing with a real wallet is tracked in plan 006 phase 4.

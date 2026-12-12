# 006 — Testing and verification

- **Status:** draft
- **Owner:** agent (automated) and user (real-wallet steps)
- **Why:**
  - Judges score "works end to end and runs from the README". The rules disqualify fabricated results.
  - Every layer needs a repeatable check, not one-off manual runs.
- **Network:**
  - **Mainnet only.** Jupiter routes mainnet only, and CoinGecko PnL, prices and pools cover mainnet tokens.
  - Testnet and devnet can't exercise this flow.
  - Risk-free checks use **transaction simulation** on mainnet: no signature, no funds moved.
- **Out of scope:** load testing, browser automation frameworks.

## Test layers

| Layer | What | How | Who |
|---|---|---|---|
| Unit | pure money and maths functions | `npm test` (node:test) | agent |
| API | each endpoint, valid and invalid input | `scripts/smoke.ts` against a running server | agent |
| Flow simulation | losers → twin → quote → unsigned tx → mainnet `simulateTransaction` | `scripts/simulate.ts <wallet>` | agent |
| Real wallet | sign in Phantom, confirm, record, CSV | manual checklist below | user |
| UI states | every loading, empty, error and wallet state | manual checklist (plan 005 phase 3) | user + agent |

## Phases

### Phase 1 — Commit the simulation script
- [ ] `scripts/simulate.ts <wallet> [symbol] [percent]` runs the same functions the server uses. It prints each step, then simulates with `sigVerify: false, replaceRecentBlockhash: true`.
- [ ] Decode Jupiter's return value (u64 little-endian output amount) and assert it's within slippage of the quote's `outAmount`.
- [ ] Exit non-zero on any failure, so it can gate a commit.
- **Done when:** running it on the test wallet passes. (A first ad-hoc run on 13 Dec passed: Pnut → moo-deng, err null, output 34,669.8 MOODENG vs quote 34,670.)

### Phase 2 — API smoke script
- [ ] `scripts/smoke.ts [baseUrl]` checks:
  - `/api/losers`: 200 for a valid wallet, 400 for a bad one
  - `/api/twins`: 200
  - `/api/quote`: 200, and 400 for a bad amount or bad percent
  - `/api/swap-tx`: 200 with a base64 transaction, 400 for bad JSON or a bad key
  - `/api/tx-status`: 200 for a known signature, 400 for a bad one
  - `/`: 200
- [ ] Run against the local server and, later, the deployed URL (plan 004 phase 3).
- **Done when:** all checks pass locally.

### Phase 3 — Unit coverage for every money path
- [ ] Already covered: `pickLosers`, `returnCorrelation`, `checkQuote`, `amountFromPercent`.
- [ ] Add with plan 003: `fillFromTx`, `priceAt`, `buildRecord`, CSV serializer.
- [ ] Rule: no money or maths function merges without a test (see `CLAUDE.md`).
- **Done when:** `npm test` covers every pure function in `src/`.

### Phase 4 — Real-wallet checklist (user, mainnet, small amounts)
**Setup:** a Phantom wallet holding a small losing position (under $5), plus about 0.01 SOL for fees.

- [ ] Connect Phantom. The address fills in.
- [ ] Find losses. The loser is listed, and its loss matches the CoinGecko PnL.
- [ ] Find twin. At least one twin shows a correlation and day count.
- [ ] Harvest into the twin at 100%. The quote card shows a verdict.
- [ ] Sign, then approve in Phantom. The status reads "Sent", then "Harvested", with a Solscan link.
- [ ] Solscan shows the loser left the wallet and the twin arrived, matching the quote within slippage.
- [ ] After plan 003: the record row appears, the CSV downloads, and its numbers match Solscan.
- [ ] Negative cases:
  - reject in Phantom: a clear message, and the button re-enables
  - analysed address differs from the connected wallet: sign is disabled, with a tooltip
- **Done when:** every box is ticked and the Solscan link is logged below.

### Phase 5 — Pre-submission gate (with plan 004)
- [ ] `npm test`, `npm run typecheck`, `scripts/simulate.ts` and `scripts/smoke.ts` (on the deployed URL) are all green.
- [ ] Full-history secret scan: `git log -p | grep -nE "CG-[A-Za-z0-9]{10,}"` must be empty.
- [ ] A fresh clone, followed by the README setup, starts the app. This proves "runs from the README".
- **Done when:** all of the above pass on 15 Dec before submission.

## Risks / open questions
- **Simulation drift:** a quote can change between the simulation and the real swap. Simulation proves the transaction is valid, not the exact fill.
- **Public RPC:** `simulateTransaction` and `getTransaction` may be rate-limited on the public endpoint. Set `SOLANA_RPC_URL` to a free dedicated RPC if flaky.
- **Demo wallet funding** is the user's step. Schedule it on 14 Dec.

## Log
- 2026-12-13: plan drafted. Ad-hoc mainnet simulation of the full flow passed (err null, 43,931 compute units, Jupiter returned 34,669.8 MOODENG vs quote 34,670).

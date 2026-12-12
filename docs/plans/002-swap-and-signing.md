# 002 — Swap and signing

- **Status:** in-progress
- **Why:**
  - The harvest only happens when the loser is actually sold.
  - One Jupiter swap, loser to twin, signed in the user's own wallet.
  - This is the Solana flow the judges score.
- **Out of scope:**
  - partial-position sizing beyond simple percentage presets
  - batching several losers into one transaction
  - devnet (Jupiter routes mainnet only)

## Phases

### Phase 1 — Verify Jupiter and token safety data (≈1h)
- [x] Call `https://lite-api.jup.ag/swap/v1/quote` for a real long-tail pair (Pnut → moo-deng). Record the response fields:
  - `outAmount`
  - `priceImpactPct`
  - `routePlan`
  - `slippageBps`
- [x] Call `POST /swap/v1/swap` with `quoteResponse` and `userPublicKey`. Confirm it returns a base64 `swapTransaction` (versioned).
- [x] Find where CoinGecko exposes mint and freeze authority for a Solana token (token info endpoint, or a security/"gt score" field).
- [x] Record the results under "Verified API facts" in `docs/project-context.md`.
- **Done when:** the field names and an example response are written down. If Jupiter fails for long-tail pairs, stop and re-plan.

### Phase 2 — Server quote with guardrails
- [x] `src/swap.ts`, `quoteHarvest(inputMint, outputMint, amountRaw)`:
  - get the Jupiter quote
  - compare its implied price with CoinGecko prices for both tokens
  - attach the safety flags
- [x] Pure function `checkQuote(...)`. It returns `ok | warn | block` with reasons:
  - block if price impact is above 5% (Jupiter priceImpactPct is a fraction: 0.05)
  - warn if price impact is 2–5%
  - warn if the Jupiter price is more than 3% from CoinGecko
  - block if mint or freeze authority is active, unless the user overrides
  - The thresholds are constants at the top of the file.
- [x] `GET /api/quote?inputMint=&outputMint=&balanceRaw=&percent=`, with validated inputs. Changed from `amountRaw`: the server computes the amount, so the client can't send a bad one.
  - The amount comes from the balances endpoint's `balance_raw`.
  - Presets are 100%, 50% and 25%, computed with integer maths (BigInt).
- [x] Test `checkQuote` with fixtures for each verdict, and test BigInt percentage amounts (no float rounding on raw amounts).
- **Done when:** the quote endpoint returns a verdict for a live pair, and the tests pass.

### Phase 3 — Build, sign, send in the browser
- [x] `POST /api/swap-tx` with `{ quote, userPublicKey }`. It returns Jupiter's `swapTransaction`. The server never signs.
- [x] Browser:
  - deserialize with `@solana/web3.js` `VersionedTransaction`, loaded as an ES module from a CDN (no bundler)
  - sign with `provider.signAndSendTransaction(tx)` (Phantom)
- [x] Confirm the transaction over RPC (`getSignatureStatuses`, polling with a timeout), then show a Solscan link.
- [x] UI per loser row:
  1. choose a twin
  2. choose a size preset
  3. review the quote card: amount in, amount out, price impact, CoinGecko comparison, verdict and reasons
  4. click "Sign in wallet"
  - The sign button stays disabled when the verdict is `block`, unless the override checkbox is ticked.
- [x] Added `GET /api/tx-status?signature=` (server-side RPC) for confirmation polling.
- **Done when:** a real small swap (under $5) lands on mainnet from a test wallet, confirmed and linked. **PENDING:** needs the user's Phantom wallet with a small losing position.

### Phase 4 — Multiple losers (cut first if short on time)
- [ ] Harvest several losers one after another in one session, each signed separately, with a running total of realised loss.
- **Done when:** two swaps in a row both confirm and the totals update.

## Risks / open questions
- **Rate limits:** Jupiter lite API limits are unknown, so cache quotes for about 10 seconds.
- **Phantom API changes:** if `signAndSendTransaction` with a `VersionedTransaction` misbehaves, fall back to `signTransaction` and send over RPC ourselves.
- **Demo wallet:** needs a small real losing position. The user funds it on 14 Dec.
- **Thin long-tail twins:** may have no Jupiter route. Show "no route" and the next twin in the list.
- **CDN dependency:** `@solana/web3.js` is loaded from esm.sh at a pinned version (1.98.0), but its sub-dependencies use ranges. A compromised CDN could tamper with transactions before signing. Mitigation: Phantom shows and simulates the transaction before approval. Post-hackathon fix: self-host a bundled copy.

## Log
- 2026-12-13: plan drafted. Jupiter quote endpoint reachable (HTTP 200).
- 2026-12-13: phase 1 done. Jupiter quote and swap verified on Pnut → moo-deng; `priceImpactPct` confirmed as a fraction; CoinGecko token `/info` gives mint/freeze/honeypot. Facts added to project-context.
- 2026-12-13: phase 2 done. Live quote for 25% of the Pnut position: $879.39 in, $873.23 out, 0.795% impact, verdict ok. 8 tests pass.
- 2026-12-13: phase 3 code done. Over HTTP: `/api/quote` 200, `/api/swap-tx` returns a 780-char base64 transaction, `/api/tx-status` reports a real signature as finalized, and bad inputs return 400. esm.sh bundle exports `VersionedTransaction`. Browser signing not yet run with a real wallet.
- 2026-12-13: mainnet simulation of the full flow (no signature): losers → twin → quote → unsigned transaction → `simulateTransaction`. Result: err null, Jupiter returned 34,669.8 MOODENG vs quote 34,670. Only the Phantom click remains unverified; that is tracked in plan 006 phase 4.

# 002 — Swap and signing

- **Status:** draft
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
- [ ] Call `https://lite-api.jup.ag/swap/v1/quote` for a real long-tail pair (Pnut → moo-deng). Record the response fields:
  - `outAmount`
  - `priceImpactPct`
  - `routePlan`
  - `slippageBps`
- [ ] Call `POST /swap/v1/swap` with `quoteResponse` and `userPublicKey`. Confirm it returns a base64 `swapTransaction` (versioned).
- [ ] Find where CoinGecko exposes mint and freeze authority for a Solana token (token info endpoint, or a security/"gt score" field).
- [ ] Record the results under "Verified API facts" in `docs/project-context.md`.
- **Done when:** the field names and an example response are written down. If Jupiter fails for long-tail pairs, stop and re-plan.

### Phase 2 — Server quote with guardrails
- [ ] `src/swap.ts`, `quoteHarvest(inputMint, outputMint, amountRaw)`:
  - get the Jupiter quote
  - compare its implied price with CoinGecko prices for both tokens
  - attach the safety flags
- [ ] Pure function `checkQuote(...)`. It returns `ok | warn | block` with reasons:
  - block if price impact is above 5%
  - warn if price impact is 2–5%
  - warn if the Jupiter price is more than 3% from CoinGecko
  - block if mint or freeze authority is active, unless the user overrides
  - The thresholds are constants at the top of the file.
- [ ] `GET /api/quote?inputMint=&outputMint=&amountRaw=`, with validated inputs.
  - The amount comes from the balances endpoint's `balance_raw`.
  - Presets are 100%, 50% and 25%, computed with integer maths (BigInt).
- [ ] Test `checkQuote` with fixtures for each verdict, and test BigInt percentage amounts (no float rounding on raw amounts).
- **Done when:** the quote endpoint returns a verdict for a live pair, and the tests pass.

### Phase 3 — Build, sign, send in the browser
- [ ] `POST /api/swap-tx` with `{ quote, userPublicKey }`. It returns Jupiter's `swapTransaction`. The server never signs.
- [ ] Browser:
  - deserialize with `@solana/web3.js` `VersionedTransaction`, loaded as an ES module from a CDN (no bundler)
  - sign with `provider.signAndSendTransaction(tx)` (Phantom)
- [ ] Confirm the transaction over RPC (`getSignatureStatuses`, polling with a timeout), then show a Solscan link.
- [ ] UI per loser row:
  1. choose a twin
  2. choose a size preset
  3. review the quote card: amount in, amount out, price impact, CoinGecko comparison, verdict and reasons
  4. click "Sign in wallet"
  - The sign button stays disabled when the verdict is `block`, unless the override checkbox is ticked.
- **Done when:** a real small swap (under $5) lands on mainnet from a test wallet, confirmed and linked.

### Phase 4 — Multiple losers (cut first if short on time)
- [ ] Harvest several losers one after another in one session, each signed separately, with a running total of realised loss.
- **Done when:** two swaps in a row both confirm and the totals update.

## Risks / open questions
- **Rate limits:** Jupiter lite API limits are unknown, so cache quotes for about 10 seconds.
- **Phantom API changes:** if `signAndSendTransaction` with a `VersionedTransaction` misbehaves, fall back to `signTransaction` and send over RPC ourselves.
- **Demo wallet:** needs a small real losing position. The user funds it on 14 Dec.
- **Thin long-tail twins:** may have no Jupiter route. Show "no route" and the next twin in the list.

## Log
- 2026-12-13: plan drafted. Jupiter quote endpoint reachable (HTTP 200); response not yet inspected.

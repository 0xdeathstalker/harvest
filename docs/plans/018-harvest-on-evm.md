# 018 — Harvesting on EVM chains

- **Status:** draft (needs the user's approval before any code)
- **Owner:** agent
- **Priority:** after the submission. Plan 016 phase 4 asked for this as a separate plan, because it adds dependencies and a new way to sign.
- **Why:** since plan 016, Harvest finds losses and same-chain twins on seven EVM chains, but the Harvest button there is disabled. Users have to make the swap elsewhere, and then Harvest can't keep a record.
- **Purpose:** the same flow as on Solana. Quote first, with guardrails; the user signs one swap in their own EVM wallet; a record is built from the confirmed transaction.
- **Out of scope:**
  - Bridging between chains (twins are on the loser's own chain).
  - Gasless or meta-transactions.
  - Any server-side signing. The server never holds a key, as on Solana.

## Decisions for the user
- **Aggregator:** a DEX aggregator with a public quote and transaction-building API that covers all seven chains. To be compared on chain coverage, rate limits, whether a key is needed, and price-impact data in the quote.
- **Wallet connection:** an EVM wallet library (a new dependency) or the injected provider (EIP-1193) alone, which needs no dependency but supports fewer wallets.

## Phases

### Phase 1 — quote with guardrails
- [ ] `GET /api/quote` takes `network`; the server asks the chosen aggregator for a quote and runs the same `checkQuote` guardrails: price impact over the threshold refused without a visible override, and minimum received shown.
- [ ] Token safety on EVM: CoinGecko's onchain token info (honeypot and tax flags, if offered) in place of Solana's mint and freeze authority checks; verify which fields exist before relying on them.
- **Done when:** a quote for a real Base loser and twin shows amounts in and out, price impact and slippage, and a high-impact pair is refused.

### Phase 2 — approval and swap, signed by the user
- [ ] Connect an EVM wallet; check it's on the loser's chain and ask it to switch if not.
- [ ] ERC-20 approval: show it as its own step, for the exact amount only (never unlimited), signed by the user.
- [ ] The swap transaction is built by the aggregator, shown before signing, and sent by the user's wallet. Gas is shown as an estimate in the native token.
- **Done when:** a small real swap on one chain completes from the user's click, with the approval and the swap each signed in the wallet.

### Phase 3 — record
- [ ] Build the harvest record from the confirmed transaction's token transfers (receipt logs), priced as on Solana, with the gas fee in the native token.
- [ ] The record joins the harvest log and the tax report, tagged with the chain.
- **Done when:** the record of the phase 2 swap matches the block explorer.

## Risks / open questions
- Approvals are a common attack surface. Exact amounts only, and a clear note of what is approved.
- Each chain has its own gas token and explorer; the record must name both.

## Log
- 2026-12-15: drafted from plan 016 phase 4. Not approved; no code.

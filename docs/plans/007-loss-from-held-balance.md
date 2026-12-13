# 007 — Loss from the held balance, not CoinGecko's unrealised PnL

- **Status:** done
- **Owner:** agent
- **Why:** The summary's "Harvestable loss" and "Tax saved" figures, and the loser table's Loss column, use CoinGecko's `unrealized_pnl_usd`. That figure doesn't measure what the user can actually sell:
  - It is `(total_buy_token_amount − total_sell_token_amount) × (price − average_buy_price_usd)`, so it uses the **net traded amount**. Checked live on 2026-12-13 for the test wallet; it matches to the cent for SOL, AVA, DOOD and TSLAx.
  - Transfers in and out are ignored, so it can be far from the wallet's real balance. In the test wallet:
    - SOL: −$1,219,426 from CoinGecko vs −$144,394 on the held 20,491 SOL
    - Pnut: −$5,146 vs −$2,189
    - AVA: −$1,014 vs −$4,102, where CoinGecko understates the loss
  - The harvest drawer and the CSV record already use `amount × (price − average buy)`, so the summary disagrees with them.
- **Fix:** loss = held `balance × (priceUsd − avgBuyUsd)`, using the balance and price from the balances call and the average buy from PnL. One formula, everywhere.
- **Out of scope:**
  - Lot-level cost basis (FIFO, specific ID). The average buy stays CoinGecko's.
  - Cost basis for tokens received by transfer. These are only flagged (phase 2), never estimated.
  - Any change to the record or CSV maths (plan 003). They already use this formula.

## Phases

### Phase 1 — compute the loss on the held balance (server)
- [x] `src/coingecko.ts`: `TokenPnl` drops `unrealizedUsd`. It keeps `avgBuyUsd` and adds `netBought` (`total_buy_token_amount − total_sell_token_amount`), which phase 2 uses.
- [x] `src/harvest.ts` `pickLosers`:
  - a holding is a loser when `avgBuyUsd` is set and `priceUsd < avgBuyUsd`
  - `lossUsd = balance × (priceUsd − avgBuyUsd)`
  - stablecoin and dust filters unchanged
  - sorted biggest loss first
  - `Loser.unrealizedUsd` is renamed `lossUsd`
- [x] `findLosers`: `harvestableLossUsd` sums `lossUsd`. `realizedPnlUsd` stays CoinGecko's total, which is a different figure and unaffected.
- [x] `test/harvest.test.ts`: update the `pickLosers` fixtures and add one case where CoinGecko's net amount differs from the balance, so the test fails if the old figure creeps back.
- **Done when:**
  - `npm test` passes
  - `/api/losers` for the test wallet gives Pnut a `lossUsd` of about −$2,189 (balance × (price − average buy) at request time), not −$5,146

### Phase 2 — flag positions whose cost basis is partly unknown
- [x] `pickLosers` sets `basisPartial: true` when `balance > netBought` by more than 1%. Part of the balance then came by transfer, so CoinGecko's average buy doesn't cover it. This is CLAUDE.md non-negotiable 6: flag implausible PnL rather than state it as fact.
  - In the test wallet: KMNO holds 588k against 431k net bought, and TSLA 29 against 10.
- [x] `web/src/lib/api.ts`: update the `Loser` type (`lossUsd`, `basisPartial`).
- [x] `web/src/components/harvest/loser-table.tsx`: read `lossUsd`. When `basisPartial` is set, show a `warning` Badge with a Tooltip: "Part of this balance was transferred in; CoinGecko's average buy may not reflect its cost."
- [x] `web/src/components/harvest/summary-stats.tsx`: no logic change, since it already reads `harvestableLossUsd`. Check that the copy still says "Estimate, not tax advice".
- [x] One `pickLosers` test for the flag.
- **Done when:**
  - `npm test` passes and the typecheck (server and web) is clean
  - in the browser with the test wallet: the summary's harvestable loss equals the sum of the table's Loss column, KMNO shows the badge, and Pnut's Loss matches the harvest drawer's 100% estimate to within price movement between calls

### Phase 3 — docs
- [x] `docs/project-context.md`, "Verified API facts": CoinGecko's `unrealized_pnl_usd` uses the net traded amount, not the balance (2026-12-13, with the evidence above).
- [x] README: the "how losses are measured" line.
- [x] Plan 005 log: the loss mismatch is resolved by 007.
- **Done when:** a grep for `unrealizedUsd` in `src/`, `web/src/` and `test/` finds nothing.

## Risks / open questions
- **Average buy covers buys only.** Tokens received by transfer, airdrop or bridge have no cost basis in CoinGecko. Phase 2 flags this instead of guessing. The alternative, counting only `min(balance, netBought)`, hides part of the balance; I recommend the flag.
- **Fewer or more losers.** A token now counts as a loser when its price is below the average buy. The old rule used CoinGecko's sign, which matches whenever `netBought > 0`. If `netBought ≤ 0` (sold more than bought, the rest transferred in), CoinGecko's figure has the opposite sign. The new rule still lists the token, and phase 2 flags it.
- **Minutes, not days.** About 1 hour of work across 2 server files, 3 web files and 1 test file.

## Log
- 2026-12-13: drafted. Cause verified live against `/onchain/wallets/{wallet}/pnl` for the test wallet `5g1m…dn8E`: `unrealized_pnl_usd` equals the net traded amount × (price − average buy), exact for SOL, AVA, DOOD and TSLAx. It diverges from held balance × (price − average buy) wherever tokens were transferred.
- 2026-12-13: approved by the user (badge for transferred-in balances).
- 2026-12-13: phase 1 done. `npm test` 16 pass (new case: loss on held balance, not net traded amount), server typecheck clean. Live `/api/losers` for `5g1m…dn8E`: Pnut `lossUsd` −2,188.79 (was −5,145.87), every row equals balance × (price − avgBuy), harvestableLossUsd −244,815.71 = sum of rows. Rows where CoinGecko's figure had the other sign (e.g. Fartcoin, pippin) now appear; phase 2 flags them. The web app still reads `unrealizedUsd` until phase 2.
- 2026-12-13: phase 2 done. `npm test` 17 pass (new case: partial-basis flag, including net sold > bought), typecheck (server + web) clean, build ok. Headless Chrome on the built app with `5g1m…dn8E`: summary −$250,122.39 = table sum −$250,122.37 (cent rounding over 35 rows); 25 of 35 rows badged "Partial basis" incl. KMNO and TSLA; tooltip text shown on hover; Pnut row −$2,164.32 vs drawer 100% estimate −$2,222.47, a 0.4% price difference between CoinGecko's balances and token endpoints fetched at different times; console clean. Also changed copy that described the old figure: summary card caption, the table column (Unrealised → Loss) and the landing card's 'Find losses' text.
- 2026-12-13: phase 3 done. project-context (verified fact + flow step 2), README CoinGecko usage line, plan 005 log updated. `grep unrealizedUsd src web/src test` finds nothing. Plan done.

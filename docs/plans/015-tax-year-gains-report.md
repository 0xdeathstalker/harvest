# 015 — Tax-year gains report

- **Status:** in-progress
- **Owner:** agent
- **Priority:** 3 of 5. Needs 014 (every swap, priced) and 013 (the user's currency).
- **Why:** Harvest's CSV covers only harvested swaps, and its cost is CoinGecko's average buy price, so it's an estimate. A gains report has to match each sale to the purchases it came from, using the method the user's country requires, and list every gain and loss of the year.
- **Purpose:** for a wallet and a tax year: every disposal with its date, proceeds, matched cost, gain or loss and holding period. Totals by short and long term. An export that an accountant or tax software can import.
- **Edge:**
  - The harvest and the report live in one place. The user sees the year's gains, harvests losses against them before 31 December, and the report updates with the harvest included.
  - Every number links to its transaction and its price source, so the report can be audited line by line. Most tools show a total you have to trust.
- **Out of scope:**
  - Filing on the user's behalf, or claiming the report is correct for any specific country without that country's rules being checked.
  - Income events (staking rewards, airdrops as income). They're listed for review, not taxed.
  - Wash-sale or anti-avoidance rules. Harvest makes no claims about them (CLAUDE.md non-negotiable 3).

## Facts and constraints
- Cost methods differ by country, for example first in, first out (FIFO), average cost, or the UK's share pooling with same-day and 30-day rules. Some countries don't allow crypto losses to offset gains at all. Each method must be implemented and checked against official guidance before it's offered.
- CoinGecko PnL gives an average buy price per token, but not individual purchases. Individual purchases come from 014.
- Tokens received by transfer have no purchase in the wallet. Today they're flagged "partial basis" (plan 007).

## Phases

### Phase 1 — lots
- [x] `web/src/lib/lots.ts` (new, pure; **changed** from `src/` because the swaps are already loaded in the browser by 014's tab): `taxEvents` turns 014's swaps into acquisitions ("lots") and disposals, per token. A swap is both: a disposal of what was sold and an acquisition of what was received, at the received value (else the sold value; unknown when neither is priced or there's no exchange rate), converted at the swap's rate.
- [x] Network fees: **cut.** CoinGecko's trade rows carry no fee, and a Solana fee is about 0.000005 SOL. SOL legs read from the RPC already include the wallet's tips. The report says fees aren't included.
- [x] Incoming transfers create lots with **unknown cost**. **Changed:** 014 lists transfers by signature without amounts, so the matcher (phase 2) treats any quantity sold beyond what the year's swaps acquired as an unknown-cost lot: bought before the year, or received by transfer. They're never zero; the user can enter a cost, or link the sending wallet if it's theirs (phase 4).
- [x] `test/lots.test.ts`: a buy, a partial sell and unpriced sides. Routed swaps are already joined into one swap by 014 (`joinTradeRows`, tested there); transfers in are tested with the matcher.
- **Done when:** lots for the user's wallet match its real history (one WIF buy, one partial sell, one PENGU acquisition).

### Phase 2 — matching methods
- [x] Pure matchers: FIFO, and average cost (`fifo`, `averageCost` in `web/src/lib/lots.ts`). They return one row per disposal and lot, like a line of Form 8949. Each returns, per disposal, the lots used, the cost and the holding period.
- [x] Property tests (in `test/lots.test.ts`; the CoinGecko cross-check is run live, see the log): total matched quantity equals the quantity sold; costs never go negative; average cost equals CoinGecko's average buy price for a wallet with no transfers (cross-check with plan 008's figures).
- [x] Jurisdiction profiles as data (`PROFILES`). The user chose the **United States** first. The profile was checked against IRS virtual currency FAQ Q6, Q16, Q21 and Q41 and Topic 409 on 2026-12-15: FIFO without specific identification, long-term when held more than one year from the day after acquisition, cost in USD at market value, the $3,000 loss limit. The FAQ says it covers transactions before 2025; since 2025, basis is tracked per wallet, so FIFO inside one wallet is the reading used. Report in USD only. (method, fee treatment, long-term threshold, "losses can offset gains": yes or no). Start with one, checked against official guidance, and write the source into the profile.
- **Done when:** for `FYJh…jVq8`, average-cost realised PnL matches CoinGecko's for tokens without transfers, to the cent, and FIFO differs only where the order of purchases matters.
- **Changed:** checked on `RXAL…eTwa` instead. Its whole history is in 2026, so the year's swaps are all its buys. `FYJh…jVq8` stops at 014's bot cap. "To the cent" can't hold for swaps from before 17 Nov 2026: they're priced from the 1-minute candle before the swap, not the trade price. The check became: amounts match, prices agree within what the candles explain.

### Phase 3 — report screen and exports
- [x] "Tax report" tab (`tax-report.tsx`). **Changed:** the year is the current one, and method and currency come from the US profile (FIFO, USD), so there's nothing to pick yet. It shows totals for gains, losses, net, short and long term; a table of disposals; a list of open issues (unknown costs, unpriced swaps, anomalous trades) that must be resolved first.
- [x] Harvests from the current session show in the report immediately (`recordSwap`; ones already in the loaded history aren't counted twice). The Swap history and Tax report tabs share one load (`useSwapHistory`).
- [x] Exports:
  - a detailed CSV with one row per matched disposal and links to each transaction
  - a common tax-software import format. **Changed:** the columns of IRS Form 8949, (a)–(e) and (h), with its part (I short-term, II long-term). These are the IRS's own columns, not one vendor's. Testing an import into tax software needs an account there, so it's still open (see Risks)
  - a printable summary (browser print to PDF, no new dependency): print CSS shows only the report, dark on white
- [x] Every export carries "Estimate, not tax advice. Check your jurisdiction." until the open-issues list is empty, and says which method and profile were used.
- **Done when:** the CSV imports without errors into the chosen tax software, and the totals there match Harvest's.
- **Changed check:** the exported totals match the screen's, every row has the same columns, and the print view shows only the report. The import into tax software is open until the user picks one they have an account with.

### Phase 4 — the user's other wallets
- [x] The user can add up to 4 more of their own addresses. Transfers between them move lots instead of creating unknown costs. `GET /api/transfers?wallets=&year=` lists each wallet's signatures for the year and reads only the transactions found in two lists (`movesFromTx`, tested). `fifo` keeps a queue per wallet, since basis is tracked per wallet. A move takes the oldest lots across, slotted in by acquisition date (tested).
- [x] Addresses stay in the browser, like records do today (`harvest.ownWallets` in localStorage).
- **Done when:** a transfer between two of the user's wallets keeps the original purchase cost and date.

### Phase 5 — review
- [ ] **Waiting on the user:** have someone with tax knowledge in the first profile's country review the method, the profile and a sample report.
- [ ] Only after that, change the wording from "estimate" to "report", for that profile only.
- **Done when:** the review is recorded in this plan's log.

## Risks / open questions
- No tax software import has been tested yet (phase 3). Form 8949 columns are the IRS's own; a vendor format (TurboTax, Koinly and others) can be added once one is chosen and tested.
- "Ready for filing" is a strong claim. Without phase 5, the report stays labelled an estimate.
- Unknown costs from transfers can dominate a wallet's figures. The screen must make them obvious and easy to fix.
- Which country to support first is the user's decision.

## Log
- 2026-12-15: drafted after a gap review against the target description.
- 2026-12-15: phase 1 done. `npm test` 35/35. The user's wallet, live: dispose 0.0025 SOL and acquire 1.308692 WIF at $0.1424; dispose 0.327173 WIF and acquire 11.567132 PENGU at $0.0354. That's the WIF buy, the partial sell and the PENGU acquisition. The SOL came by transfer, so it gets an unknown cost in phase 2.
- 2026-12-15: phase 2 done. `npm test` 39/39 (holding period at exactly one year and one day after, FIFO with partial lots and a shortfall, matched quantity = quantity sold, no negative cost, average cost). `RXAL…eTwa` live, average buy price from the year's swaps vs CoinGecko's PnL:
  - Amount bought identical for HIGGS, STONK, AI and FIRECAT; MEW within 0.01%.
  - Price: STONK 0.00%, MEW −0.07%, FIRECAT −0.32%, HIGGS +0.86%, AI +3.56%. AI was bought before 17 Nov, so it's priced from candles.
  - SOL and USDT differ because CoinGecko counts routing hops (see 014).
  - Net for the year: FIFO −$404.67, average cost −$404.35. Gains and losses split differently ($289.66 / −$694.33 vs $199.53 / −$603.88), which is where the order of purchases matters. 26 rows have an unknown cost: tokens that came in by transfer.
- 2026-12-15: phase 3 done. `npm test` 42/42 (USD valuation, session records, Form 8949 dates, cents and parts). Headless Chrome on `RXAL…eTwa` (display currency EUR; the report stays in USD as the profile requires): 132 disposals, short-term −$404.67, gains +$289.66, net −$404.67, the same as phase 2's server-side run. Open issues: unknown cost for USDC, SOL and USDT (26 rows). The Form 8949 CSV has 132 rows, all with 7 columns, and sums to −$404.70 across the 106 rows with a known gain: rows rounded to the cent, as the form is filled in. Switching to Swap history afterwards showed the same load (80 swaps). The user's wallet at 390px: 2 disposals, the SOL one with unknown cost, page 390px wide. The print view shows only the report, dark on white, with no buttons.
- 2026-12-15: phase 4 done. `npm test` 45/45. Live: the user's wallet was funded with 0.005 SOL by `9E2P…nhqj` (19 transactions; it bought SOL the same day). `/api/transfers` found that one move in 1.3 s and rejects one wallet or a bad address. In the browser, before adding `9E2P…` the 0.0025 SOL disposal had an unknown cost. After adding it, the disposal is matched to two of `9E2P…`'s own SOL purchase lots (0.001523 and 0.000977 SOL) with their costs and dates. The report reads "2 wallets, 1 transfer between them", and the address is saved in the browser. Phase 5 needs a human reviewer, so the plan stays in progress until then.

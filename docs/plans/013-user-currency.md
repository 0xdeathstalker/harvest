# 013 — Amounts in the user's currency

- **Status:** done
- **Owner:** agent
- **Priority:** 1 of 5 in the gap list (see the roadmap). Smallest change, no dependencies, and plans 014 and 015 need it.
- **Why:** every amount in Harvest is in US dollars. Most people file taxes in their own currency, and a tax figure in the wrong currency has to be converted by hand, which is where mistakes creep in. The target description asks for "the user's currency".
- **Purpose:** the user picks a currency once. Every amount shown, and every amount in the CSV, uses that currency. Each swap is converted at the exchange rate of its own time, not today's rate.
- **Edge:** tools built on US-dollar APIs usually convert at today's rate, or not at all. Converting each swap at the rate of its own minute, and printing that rate next to it, makes the record easy to check.
- **Out of scope:**
  - Official central-bank rates (for example ECB or RBI reference rates). Some tax authorities require them; that's a later option.
  - Showing wallet balances in crypto units other than the token itself.

## Facts this plan relies on (checked 15 Dec 2026)

- `GET /exchange_rates` returns 97 currencies as BTC rates (for example EUR 41,063.70, USD 44,071.12, INR 4,063,251.09). Dividing two rates gives a cross rate: EUR per USD = 41,063.70 / 44,071.12.
- `GET /coins/bitcoin/history?date=DD-MM-YYYY` returns `market_data.current_price` in every currency for that day. On 30 Jun 2026 it gave 0.87560 EUR, 94.791 INR and 0.75452 GBP per USD.
- `GET /coins/bitcoin/market_chart/range?vs_currency=eur&from&to` returned 4 points for a 3-hour window, so rates finer than a day exist for recent dates.
- These are rates implied by bitcoin's price in each currency, not official rates. They must be labelled that way.

## Phases

### Phase 1 — rates on the server
- [x] `src/fx.ts` (new): `usdTo(currency, unixTs)` returns the rate and its source time. It uses the closest `market_chart/range` point within an hour of the swap, falls back to that day's `/coins/bitcoin/history`, and returns null rather than guessing when neither exists.
- [x] A pure `crossRate(btcRates, from, to)` for the live rate, from `/exchange_rates`.
- [x] Cache: today's rates for a short time, past days indefinitely, through `cgGet`'s existing disk cache.
- [x] `GET /api/fx?currency=&ts=` in `src/app.ts`; validate the currency against the list `/exchange_rates` returns.
- [x] `test/fx.test.ts`: cross-rate maths, nearest-point choice, the null case, and a currency that isn't in the list.
- **Done when:** `npm test` passes, and `/api/fx?currency=eur&ts=` for the user's real harvest (14 Dec 2026, 20:28 UTC) returns a rate with its source time.

### Phase 2 — display
- [x] `web/src/lib/format.ts`: `money(value, fx)` and `price(value, fx)` using `Intl.NumberFormat` with each currency's own decimals. `usd()` stays for amounts that are records (harvest log, the drawer's realised figure) until phase 3. Live call sites take formatters from `useMoney()` in `web/src/lib/currency.tsx`.
- [x] A currency picker in the header (shadcn `Select`, added), saved in `localStorage`. **Changed:** it defaults to USD, not the browser locale's currency: browsers give a region, not a currency, and mapping one to the other needs a table. On phones the wallet button reads "Connect" so the header still fits at 390px.
- [x] Summary cards, the losses table and the quote drawer convert with the live rate. A small "rate: 1 USD = 0.93 EUR (CoinGecko, via BTC)" line sits under the summary.
- [x] USD stays the source of truth: conversion only happens on display, so no maths changes.
- **Done when:** switching to EUR, INR and GBP changes every amount on the page, and switching back to USD gives exactly today's figures.

### Phase 3 — records and CSV
- [x] `src/record.ts`: `buildRecord` gains `currency`, `fx_rate_usd_to_currency`, `fx_rate_time_utc`, plus `proceeds_in_currency`, `cost_basis_in_currency` and `realised_pnl_in_currency`. The USD columns stay, so nothing is lost.
- [x] `/api/fill` accepts `currency` and uses phase 1's rate at the swap's block time.
- [x] `web/src/lib/csv.ts`: header line "Converted with CoinGecko BTC-implied rates at each swap's time".
- [x] Records made before the currency changes keep their own currency; the log shows each row in its own currency at its own rate (`recordMoney`), and the total falls back to USD when rows differ.
- [x] Tests: a record in EUR matches USD × rate; a missing rate leaves the converted fields empty with a note.
- **Done when:** the user's real harvest, added by signature with EUR selected, shows EUR amounts whose ratio to the USD columns equals the printed rate.

### Phase 4 — docs
- [x] README: how currencies work and where the rates come from.
- [x] `docs/project-context.md`: the facts above under "Verified API facts".
- **Done when:** the README describes the source and the label of the rates.

## Risks / open questions
- Rates implied by bitcoin can differ slightly from official rates. Label them, and keep the USD columns so an accountant can redo the conversion.
- ~~How finely `market_chart/range` resolves older dates.~~ Measured in phase 1: 5-minute recent, hourly older.

## Log
- 2026-12-15: drafted after a gap review against the target description. Exchange-rate endpoints checked live.
- 2026-12-15: approved. `market_chart/range` gives 5-minute BTC points for recent dates and hourly ones back to at least March 2024, so a point within an hour almost always exists; the daily snapshot is only the fallback.
- 2026-12-15: phase 1 done. `npm test` 24/24, typecheck clean. Live: `/api/fx?currency=eur&ts=<user harvest, 14 Dec 20:28:38 UTC>` gave 0.930753 from the 20:30 point (INR 92.149, GBP 0.778272); 30 Jun 2024 gave EUR 0.933228; unknown currency and bad ts return 400.
- 2026-12-15: phase 2 done. Headless Chrome at 1440px on `5g1m…dn8E`: harvestable loss −$423,458.48 / −€394,715.39 / −₹39,048,315.15 / −¥68,561,838; table values, prices and losses convert too; switching back to USD gives the same figures exactly. At 390px the page is 390px wide (405 before shortening the wallet button). `npm test`, typecheck and the web build pass; eslint shows the same 3 errors as before this change, none in new code. The quote drawer uses the same formatter but wasn't opened in the check.
- 2026-12-15: phase 3 done. `npm test` 25/25, typecheck clean. Live `/api/fill` on the user's harvest `55H3…mBz`: EUR rate 0.930753 (20:30 UTC point), proceeds €0.0330595, realised −€0.0000720, both exactly USD × rate; INR 92.148931 likewise; `currency=zzz` returns 400. In headless Chrome with EUR selected, adding the swap by signature shows €0.03 / €0.03 / −€0.00 in the log and a EUR total.
- 2026-12-15: phase 4 done. README and project-context updated. Plan done.

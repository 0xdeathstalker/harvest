# Harvest — Project Context

> "Find your losing Solana bags, realise the loss before Dec 31, and keep the same market exposure."

## Hackathon

- **Event:** Long Tail, a CoinGecko API hackathon on Solana run by CoinGecko API and Superteam Earn.
  - https://superteam.fun/earn/hackathon/long-tail/
- **Track:** Trading & Financial Markets.
  - Listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
  - Scope: trading bots, backtesters, and tools for sizing and managing positions or money.
- **Deadlines:**
  - Submission closes **15 Dec 2026, 23:59 UTC**.
  - Results: 22 Dec 2026.
  - The hackathon Analyst API plan is valid until 31 Dec 2026.
- **Prizes per track (5 winners):** 1st $3,000 USDC, 2nd $2,000, 3rd $1,250, each plus a 1-year CoinGecko Lite plan. 4th and 5th get a 1-year Analyst plan only.
- **Field size:** about 1,500 entries in total. Per track: Agents 443, Analytics 360, **Trading 319**, Consumer 279, Seeker 102. Source: an organiser tweet, as cited in research.
- **Help:** builders Telegram https://t.me/+uEoXo_kXpe84NjM9 · support@coingecko.com

### Judging criteria

1. **Usefulness:** a real problem for a specific user.
2. **CoinGecko data at work:** the data drives the product.
3. **Execution:** works end to end and runs from the README.
4. **Solana integration:** wallet, signed transaction, onchain data.
5. **Design and demo:** clear UX and a 3-minute story.

Trading-track lens: **"are the numbers right and the risk handled?"**

### Hard rules (breaking any one disqualifies the entry)

- CoinGecko API data is **core**.
- A real Solana flow.
- Built from 1 Dec 2026.
- Show **"Data by Coingecko API"** wherever CoinGecko data appears.
- **Disqualifiers:**
  - no working build (slides, mock-ups, concept videos)
  - leaked API keys
  - fabricated results
  - template or Builder Kit re-skins (https://faint-thicket-5vqq.here.now/)
  - one project entered in several tracks

### Submission checklist

- [ ] Live app or demo link
- [ ] Public GitHub repo
- [ ] Demo video, 3 minutes or less, viewable by anyone with the link
- [ ] README with:
  - setup steps
  - "How Coingecko API is used"
  - "How Solana is used"
  - 2–4 screenshots or GIFs
- [ ] `.env.example` with no real keys
- [ ] On Superteam Earn: project name, team X handles, country

## Product

### Problem

- Solana traders hold losing long-tail tokens.
- Selling them before 31 Dec realises a capital loss that can offset gains, but they don't want to give up their market exposure.
- General tax tools (Koinly, CoinTracker, Blockpit, TokenTax) flag losses but price obscure long-tail tokens poorly.
- None of them keeps exposure by swapping into a correlated "twin" token in the same transaction.

### User

A Solana trader with realised gains this year and some underwater long-tail positions.

### Flow

1. **Connect wallet** (Phantom) or paste an address (read-only mode).
2. **Find losers.** Tokens priced below their CoinGecko average buy. Loss = held balance × (price − average buy), not CoinGecko's `unrealized_pnl_usd` (see Verified API facts).
3. **Pick a twin** for each loser:
   - a token with high return correlation, measured on 30-day OHLCV
   - in the same CoinGecko category where one is available
   - with a deeper pool
4. **Estimate.** The user enters a tax rate. Show the loss realised and the estimated tax saved, labelled **"estimate, not tax advice"**.
5. **Execute.** One Jupiter swap, loser to twin, signed in the wallet.
6. **Record.** Export a CSV with these columns:
   - transaction signature and timestamp
   - amounts
   - CoinGecko price at execution
   - cost basis from PnL
   - realised loss

**Stretch:** a shareable year-end "Wrapped" card. The research panel suggested merging Harvest with "Wallet Wrapped".

### Demo beat (60 seconds)

1. Paste a wallet. The screen shows "$1,240 harvestable · keep 0.91-correlated exposure via twin".
2. Sign the swap.
3. The CSV downloads.

All numbers in the demo are live, never illustrative.

### Scope plan

- **13 Dec:**
  - scaffold
  - PnL fetch and loser list
  - twin selection (correlation from OHLCV)
  - read-only UI
- **14 Dec:**
  - Jupiter quote and swap
  - Phantom signing
  - CSV export
  - tax-saved estimate
- **15 Dec:**
  - polish and attribution
  - README
  - demo video
  - submit before 23:59 UTC
- **Cut first:** the Wrapped card, category matching (fall back to correlation only), multi-loser batching.

## Verified API facts (13 Dec 2026)

- **Minute OHLCV for execution prices (13 Dec):** `/onchain/networks/solana/pools/{pool}/ohlcv/minute?before_timestamp=&limit=5&token={mint}&currency=usd` returned candles for USDT and USDC around a real swap (12 Dec 20:05 UTC). Closes were 1.00047 and 1.00052. `before_timestamp` is inclusive, so pass the swap minute start minus 1.
- **Solana RPC `getTransaction`** (jsonParsed, maxSupportedTransactionVersion 0) gives pre and post token balances with owner, enough to compute the actual fill. It returns null for a few seconds after confirmation.
- **`realized_pnl_usd` treats unbought tokens as free (13 Dec, plan 008).** When a wallet sold more than it bought, CoinGecko books the extra as pure profit: the test wallet bought 1.95M USDT, sold 6.44M, and shows +$4.49M "realised". Harvest uses `min(bought, sold) × (average sell − average buy)` and excludes stablecoins. Where sold ≤ bought this equals CoinGecko's figure to the cent (cbBTC, SOL).
- **Native and wrapped SOL are separate balance rows (13 Dec).** Native SOL has the address `11111111111111111111111111111111` (32 ones) and WSOL has `So111…112`. PnL has only a WSOL row, so native SOL never shows up as a loss (plan 008 phase 3, held).
- **Jupiter `wrapAndUnwrapSol` (13 Dec).** It defaults to `true`, which pays a WSOL input from native SOL. To sell a WSOL balance, send `false`. Checked by simulation: the WSOL account falls by exactly the quoted amount.
- **`unrealized_pnl_usd` ignores transfers (13 Dec, plan 007).** In wallet PnL it equals `(total_buy_token_amount − total_sell_token_amount) × (price − average_buy_price_usd)`: the net traded amount, not the balance held. This was exact to the cent for SOL, AVA, DOOD and TSLAx in the test wallet `5g1m…dn8E`. Where tokens were transferred, it is far off (SOL −$1.22M vs −$144k on the held balance) and can even have the wrong sign. Harvest therefore computes loss as held `balance × (price − average_buy_price_usd)`, and flags "partial basis" when the balance exceeds the net bought amount.

- **Base URL and auth:** `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. The ping test returned 200.
- **Wallet PnL works on Solana.**
  - Request: `GET /onchain/wallets/{address}/pnl?networks=solana`. This is an Analyst-plan-and-above endpoint.
  - Wallet totals returned:
    - `total_realized_pnl_usd`
    - `total_unrealized_pnl_usd`
    - `total_tokens`
  - Per-token fields in `token_stats[]`:
    - `address`, `symbol`
    - `realized_pnl_usd`, `unrealized_pnl_usd`
    - `average_buy_price_usd`, `average_sell_price_usd`
    - buy and sell counts, amounts and USD totals
  - Supports a `sort` param (by PnL or by buy/sell volume).
  - All networks in one call must be from the same VM family.
  - **Anomaly:** a bot wallet showed $4.5M "realized PnL" on USDT, a stablecoin. Exclude stablecoins and sanity-check values before showing them.
- **Onchain OHLCV:** `/onchain/networks/solana/pools/{pool}/ohlcv/{day|hour|minute}?before_timestamp=&limit=&token=&currency=usd`
  - `before_timestamp` is inclusive.
  - Periods with no trades have no candle: 48 hourly candles requested returned 27. Never interpolate.
  - History depth varies by pool; check `pool_created_at`.
  - The public API is capped at 180 days. The Analyst key goes further.
- **Pool selection:**
  - **Don't rank by `reserve_in_usd`.** Fake pools report reserves above $1B with no trades.
  - The token-level OHLCV endpoint also picks a fake pool for WSOL, with candles hours stale.
  - **Rank pools by 24h unique traders** (`transactions.h24.buyers + sellers`) from `/onchain/networks/solana/tokens/{mint}/pools`.
- **Wallet balances (verified 13 Dec):** `GET /onchain/wallets/{address}/balances?networks=solana`.
  - Per holding, it returns:
    - `address`, `symbol`, `decimals`
    - `coingecko_coin_id`
    - `balance`, `balance_raw`
    - `price_usd`, `value_usd`
    - `total_reserve_in_usd`
  - The path is `/balances`; `/token_balances` returns 404.
  - PnL doesn't include current balances, so join the two on the mint address.
- **Categories (verified 13 Dec):**
  - `/coins/{id}` gives category names. Example: Pnut has "Solana Meme", "Zoo-Themed", "Memorial Themed" and others.
  - `/coins/categories` maps each name to its id and market cap.
  - `/coins/markets?category={id}` lists the top coins in a category.
  - `/coins/list?include_platform=true` maps coin ids to Solana mints. It's about 3.8 MB; cache it for a day.
- **Twin search works live (13 Dec):**
  - For Pnut, it searched the "Memorial Themed" and "Zoo-Themed" categories.
  - Results: moo-deng with r=0.81 over 30 days (133 traders in 24h), harambe-2 with r=0.76 (52 traders).
  - Twins with fewer than 50 unique traders in 24h are filtered out as too thin to buy into.
- **Jupiter (verified 13 Dec):**
  - Quote: `GET https://lite-api.jup.ag/swap/v1/quote?inputMint&outputMint&amount(raw)&slippageBps`. No key needed.
    - Returns `inAmount`, `outAmount`, `otherAmountThreshold`, `priceImpactPct`, `routePlan[].swapInfo.label`, `swapUsdValue` and `transactionVersion: 0`.
    - Routed Pnut to moo-deng via 2 Raydium hops.
  - **`priceImpactPct` is a fraction, not a percent.** 0.0587 on a $22.6k swap means 5.9%; 0.846 on a $2.26M swap means 84.6%. Even a $23 swap showed 0.007, so fees appear to be included.
  - Swap: `POST /swap/v1/swap {quoteResponse, userPublicKey, dynamicComputeUnitLimit}` returns `swapTransaction` (base64, version 0), `lastValidBlockHeight`, `prioritizationFeeLamports` and `simulationError`.
- **Token safety (verified 13 Dec):** `GET /onchain/networks/solana/tokens/{mint}/info` returns:
  - `mint_authority` and `freeze_authority`: "no" in both examples (presumably "yes" when active)
  - `is_honeypot`: "unknown" in both examples
  - `gt_score` (0–100) and `gt_score_details`
  - `holders.count` and `holders.distribution_percentage.top_10`
  - Examples: moo-deng scored 51 with 59% held by the top 10; Pnut scored 80 with 72%.
- **Wallet history and more (checked 15 Dec 2026, for plans 013–017):**
  - `GET /onchain/networks/solana/wallets/{a}/trades?from&to&cursor` lists a wallet's DEX trades priced at trade time. `from` and `to` are at most 30 days apart, with 100 rows a page. A routed swap comes back as one row per hop with the same `tx_hash`, and its rows can straddle two pages. History starts at about 17 Nov 2026 20:00 UTC for every wallet checked; whether that's fixed or a rolling window of about 27 days isn't known yet. `per_page` goes up to 300. Anomalous trades are left out unless `include_anomalous=true`, which can leave a route with a hop missing. The SOL amounts are the pool's; the wallet's own balance change also includes its tips. Rows carry no symbols: `/onchain/networks/solana/tokens/multi/{up to 30 mints}` gives them in one call. Over a 154-transaction wallet, per-token buy and sell counts matched CoinGecko PnL exactly for non-stable tokens. PnL counts each hop routed through SOL and doesn't count a stablecoin as sold when it only paid for a token (plan 014).
  - **IRS rules used by the US report (checked 15 Dec 2026, irs.gov virtual currency FAQ and Topic 409):** FIFO when units aren't specifically identified (Q41); long-term when held more than one year, counting from the day after acquisition (Q6); a coin received in a swap has a cost equal to its USD market value at receipt (Q21); swapping crypto for crypto is a disposal (Q16); a net capital loss reduces other income by up to $3,000 ($1,500 married filing separately), with the rest carried forward (Topic 409). The FAQ says it covers transactions before 2025; from 2025 basis is tracked per wallet.
  - **Solana RPC (checked 15 Dec 2026):** version 1 transactions exist (one in 150 on a test wallet). `getTransaction` with `maxSupportedTransactionVersion: 0` refuses them; with `1` they parse the same way. Helius accepts batched JSON-RPC, but a batch of 150 `getTransaction` calls got 429; batches of 20 are fine. Bots and fast routes pay SOL tips of a few thousand lamports beside the network fee, and some routes leave token dust (for example 0.000082 USDC) in the wallet.
  - `GET /onchain/networks/solana/wallets/{a}/transfers` lists token transfers with a direction. It doesn't cover native SOL.
  - `GET /onchain/networks/{n}/pools/{p}/liquidity_events` covers only PumpSwap and Meteora DAMM v2 on Solana, from May 2026. Twelve Raydium, Orca and Meteora pools returned 400.
  - `GET /exchange_rates` lists 97 currencies as BTC rates. `/coins/bitcoin/history` gives a past day's rate in every currency. `/coins/bitcoin/market_chart/range` over a 2-hour window returns 5-minute points for the last day and hourly points for older dates (checked back to March 2024). Of the 81 fiat currencies, all are valid `Intl.NumberFormat` codes; `vef` and `xdr` are included. Plan 013 uses these.
  - Wallet PnL and balances work for EVM wallets (`networks=eth,base`). Mixing Solana and EVM in one call returns 400. `/onchain/networks` lists 222 networks.
- **Not yet verified:**
  - tokens with no `coingecko_coin_id` get no twin (shown as a note)
  - Jupiter quote and swap API behaviour for long-tail pairs
  - accuracy of wallet PnL cost basis for tokens received by transfer or airdrop

## Competition

- **Inside the hackathon:** no tax-loss or harvest repos found as of 13 Dec. GitHub search only matches repo names and descriptions.
- **Outside the hackathon:** Koinly, Blockpit and TokenTax flag losses. CoinTracker's paid plans can also swap from self-custody wallets.
- **Harvest's edges:**
  1. Solana-native and free.
  2. Long-tail token pricing from CoinGecko onchain data.
  3. Keeps exposure through a correlated twin, in a single signed swap.
- Don't claim to be "the first tax-loss harvester".

## Risks

1. **Tax/legal:** always show "not tax advice, check your jurisdiction". Make no wash-sale claims.
2. **PnL accuracy:** filter stablecoins, flag implausible values, and show the data source.
3. **Twin quality:** correlation on thin long-tail data is noisy. Show the correlation value and the sample size, and require a minimum number of candles.
4. **Demo wallet:** needs a wallet with real losing positions to sign live. Prepare it on 14 Dec.

## Research sources

- Idea origin and scoring: https://github.com/Jds-23/long-tail-research (HANDOFF.md, idea "N2 Harvest")
- CoinGecko wallet PnL: https://docs.coingecko.com/reference/wallet-pnl.md
- CoinGecko docs index: https://docs.coingecko.com/llms.txt

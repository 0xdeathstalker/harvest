# 017 — Liquidity-pool moves

- **Status:** done (phase 2 and fees deferred)
- **Owner:** agent
- **Priority:** 5 of 5. The least data support and the most varied tax treatment.
- **Why:** many Solana traders provide liquidity. Adding or removing liquidity changes what they hold, and fees earned in a pool are income in many countries. A gains report that ignores LP moves is wrong for these users.
- **Purpose:** detect when a wallet adds or removes liquidity, price both tokens at that time, and include the result in the history (014) and the report (015), with the tax treatment chosen by the user's profile.
- **Edge:** LP moves on Solana are poorly covered by general tax tools, especially concentrated-liquidity positions held as NFTs. Pricing them from the pool's own minute data, with each step shown, is rare.
- **Out of scope:**
  - Yield farming rewards, lending and borrowing.
  - Impermanent loss as a reported figure; it isn't a tax event in itself.

## Facts this plan relies on (checked 15 Dec 2026)
- `GET /onchain/networks/{network}/pools/{pool}/liquidity_events` (Analyst plan) lists add and remove events per pool, with history only from May 2026. On Solana it covers **PumpSwap and Meteora DAMM v2 only**. Twelve of the most-traded SOL pools (Raydium, Raydium CLMM, Orca, Meteora) returned 400: "Liquidity events are not tracked for this network or DEX."
- The endpoint is per pool, not per wallet, so it can confirm a move but not find a wallet's moves.
- `balanceDeltas` (plan 012) already reads any transaction as balance changes, which is the starting point for detection.

## Phases

### Phase 1 — detect LP moves
- [x] `src/lp.ts` (new, pure): `lpMoveFromTx` classifies a transaction as "add liquidity" (two tokens out, an LP token or a position NFT in) or "remove liquidity" (the reverse), from balance changes plus the program id. Both pool tokens must move: a swap through the same program is one in, one out.
- [x] Start with the DEXes CoinGecko covers (PumpSwap `pAMMBay6…`, Meteora DAMM v2 `cpamdpZC…`), so detection can be cross-checked against `liquidity_events`. PumpSwap gives a fungible LP token; Meteora DAMM v2 a position NFT (amount 1).
- [x] Fixtures from real mainnet transactions for each DEX, in `test/lp.test.ts` (`test/fixtures/lp-moves.json`: 2 adds and 2 removes per DEX, with CoinGecko's event for each, trimmed to the fields read; `lp-swap.json`: a PumpSwap swap).
- **Done when:** every fixture is classified correctly, and the CoinGecko events for the same transactions agree on amounts. **Changed:** SOL agrees within 0.005, because the wallet's SOL change includes rent for the accounts the pool program opens or closes. One PumpSwap removal (`5RTx…`) is the exception: the signer kept 0.0034 SOL of CoinGecko's 121.88, the rest going to another account in the same transaction. Each move is taken from the wallet's own balance changes, so its records show what it actually received.

### Phase 2 — more DEXes
- [ ] Raydium (standard and CLMM), Orca Whirlpools, Meteora DLMM, one at a time, each with fixtures. **Deferred (deadline):** CoinGecko doesn't track these, and the programs' own log lines ("Deposit", "Withdraw") also appear on swaps through them, so there's no reliable truth to check fixtures against yet. Adding to an existing concentrated position moves no NFT, which the classifier doesn't handle yet.
- [ ] Concentrated-liquidity positions: track the position NFT as the holding, and price it as the value of its two tokens.
- **Done when:** a test wallet with positions on each DEX shows every add and remove.

### Phase 3 — pricing and tax treatment
- [x] Price both tokens with 1-minute candles at the time of each move (`priceAt`). A token CoinGecko can't price stays "No price", never a guess. For example, the transaction that creates a pool has no candle before it.
- [x] Profiles from 015 decide whether adding liquidity is a disposal, and how fees earned are treated. The default lists LP moves for review without taxing them. **Changed:** only the default exists (the US profile lists them for review), so no profile setting was added.
- [ ] Fees earned: the difference between tokens removed and tokens added, after price changes, shown separately. **Deferred:** it needs each removal matched to its adds by pool and share; the screen says fees aren't separated yet.
- **Done when:** a full add-then-remove cycle in a test wallet shows amounts, prices and fees that match Solscan.

### Phase 4 — screen and export
- [x] LP moves in their own section of the Tax report tab ("Liquidity moves", read on request), marked Add or Remove with the DEX, plus a "Liquidity CSV". **Changed:** not mixed into the swap history tab, whose rows and CSV are swaps. `GET /api/lp-moves?wallet=&year=[&before=]` reads 50 transactions a call (100 took up to 55 s against Vercel's 60 s); the client follows `next` for up to 2,000 transactions.
- **Done when:** the report for a wallet with LP moves shows them under the chosen profile's treatment.

## Risks / open questions
- Each DEX has its own program and account layout, and they change. Fixtures from real transactions guard against silent breakage.
- Tax treatment of LP moves is unsettled in many countries. Default to "listed for review", never to a confident figure.

## Log
- 2026-12-15: drafted. Liquidity events coverage checked live against twelve Solana pools.
- 2026-12-15: the user asked for the plans to be executed in order. Phase 1 done. `npm test` 51/51: all 8 fixtures are classified as CoinGecko says, base amounts agree to 1e-9, SOL within rent except `5RTx…`, and the PumpSwap swap, a failed transaction, an unrelated wallet and a transaction without an LP program are not LP moves. Without the both-tokens rule, the swap was classified as an add.
- 2026-12-15: phases 3 and 4 done on the two DEXes from phase 1; phase 2 and fee separation deferred (see above). `npm test` 52/52.
  - A live wallet scan of `B9NH…` showed two removals whose SOL went to another account, leaving a 1-lamport change, so they read as adds. Fixed: SOL changes under 0.00001 are ignored. New test.
  - `B9NH…` now lists 6 PumpSwap moves. The largest removal is valued at $51,688.94; CoinGecko's own event says $51,866 (0.3%, candle vs trade price). The pool-creating add has no price.
  - `Ga4A…` lists 2 Meteora DAMM v2 moves; the user's wallet lists none.
  - In the browser the section loads and offers the CSV; the page is 1280 px and 390 px wide at those widths.

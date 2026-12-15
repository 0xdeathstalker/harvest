# 017 — Liquidity-pool moves

- **Status:** in-progress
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
- [ ] Raydium (standard and CLMM), Orca Whirlpools, Meteora DLMM, one at a time, each with fixtures.
- [ ] Concentrated-liquidity positions: track the position NFT as the holding, and price it as the value of its two tokens.
- **Done when:** a test wallet with positions on each DEX shows every add and remove.

### Phase 3 — pricing and tax treatment
- [ ] Price both tokens with 1-minute candles at the time of each move (`priceAt`).
- [ ] Profiles from 015 decide whether adding liquidity is a disposal, and how fees earned are treated. The default lists LP moves for review without taxing them.
- [ ] Fees earned: the difference between tokens removed and tokens added, after price changes, shown separately.
- **Done when:** a full add-then-remove cycle in a test wallet shows amounts, prices and fees that match Solscan.

### Phase 4 — screen and export
- [ ] LP moves in the history tab, marked by type; their own section in the report and exports.
- **Done when:** the report for a wallet with LP moves shows them under the chosen profile's treatment.

## Risks / open questions
- Each DEX has its own program and account layout, and they change. Fixtures from real transactions guard against silent breakage.
- Tax treatment of LP moves is unsettled in many countries. Default to "listed for review", never to a confident figure.

## Log
- 2026-12-15: drafted. Liquidity events coverage checked live against twelve Solana pools.
- 2026-12-15: the user asked for the plans to be executed in order. Phase 1 done. `npm test` 51/51: all 8 fixtures are classified as CoinGecko says, base amounts agree to 1e-9, SOL within rent except `5RTx…`, and the PumpSwap swap, a failed transaction, an unrelated wallet and a transaction without an LP program are not LP moves. Without the both-tokens rule, the swap was classified as an add.

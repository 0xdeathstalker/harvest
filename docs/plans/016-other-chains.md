# 016 — Other chains

- **Status:** in-progress
- **Owner:** agent and user (choice of chains, wallet library)
- **Priority:** 4 of 5. Reading other chains reuses CoinGecko endpoints Harvest already calls; harvesting on them needs new dependencies and its own testing.
- **Why:** many Solana traders also hold tokens on Ethereum and its layer 2s. A tax report covers all of a person's wallets, and losses on one chain can offset gains on another.
- **Purpose:** in order: show losses and twins on EVM chains (read-only), then include their swaps in the history and report (014, 015), then harvest on them.
- **Edge:** one view of losses across Solana and EVM chains, with twins chosen per chain. Few tools do both, and none harvest on both.
- **Out of scope:**
  - Bridging tokens between chains.
  - Non-EVM chains other than Solana, until the EVM path is proven.
  - Native ETH transfers in history: CoinGecko's transfers endpoint doesn't cover native tokens yet.

## Facts this plan relies on (checked 15 Dec 2026)
- `GET /onchain/wallets/{address}/pnl?networks=eth,base` and `/balances?networks=eth,base` both worked for an EVM wallet in one call (47 tokens with PnL, 744 holdings).
- Mixing Solana and EVM in one call returns 400: "EVM networks can be queried together; non-EVM networks must be queried separately". So Solana and EVM need separate calls.
- Both wallet endpoints are **paged** (checked 15 Dec 2026): `balances` returns 50 holdings a page, most valuable first, and `pnl` 100 tokens a page, with `&page=N`. Before this plan Harvest read only page 1, on Solana too. Each row carries `network`. A balances page took about 1.7 s for a wallet with thousands of tokens; a pnl page about 0.3 s.
- `/onchain/networks` gives each network's `coingecko_asset_platform_id`, the key used in `/coins/list` platforms: solana=solana, eth=ethereum, base=base, arbitrum=arbitrum-one, optimism=optimistic-ethereum, polygon_pos=polygon-pos, bsc=binance-smart-chain, avax=avalanche.
- `/onchain/networks` lists 222 networks. Wallet transfers support 16 named networks, including eth, base, bsc, polygon_pos, arbitrum, optimism and avax.
- `/coins/list?include_platform=true` (already cached by Harvest) maps coin ids to token addresses on every platform, so twin search can work per chain.
- Jupiter is Solana-only. EVM swaps need another aggregator.

## Phases

### Phase 1 — EVM losses, read-only
- [x] Accept an EVM address (`0x…`) as well as a Solana one; route `/w/<address>` by format (`web/src/lib/route.ts`, its tests). **Changed:** no EIP-55 checksum check, which would need keccak (a new dependency); CoinGecko rejects unknown addresses.
- [x] `src/coingecko.ts`: `walletBalances` and `walletPnl` ask for Solana or the EVM networks by address format, and read every page, four at a time. Balances stop at the first page ending under $0.10, and at most at the 500 most valuable holdings. PnL stops at 2,000 tokens.
- [x] `pickLosers` matches a holding to its PnL by network and address (`tokenKey`; EVM case-insensitive); each loser carries its network. Stablecoins are matched by their address on each network (`addressById`, from the coin list's platforms).
- [x] The losses table shows a network badge. **Changed:** sorted by loss across chains instead of grouped, since the badge already says which chain. On an EVM wallet the header reads "EVM chains · read-only". Swap history, the tax report and the harvest log are hidden (they read Solana transactions), and twins say "Solana only, for now" until phase 2.
- **Done when:** the EVM test wallet shows losers per chain, and the totals match CoinGecko PnL for tokens without transfers.

### Phase 2 — twins per chain
- [x] `findTwins` takes a network: category members are mapped to that chain's addresses; pools and candles come from that network.
- [x] Twins must be on the same chain as the loser, since bridging is out of scope. `/api/twins` takes `network` (validated against the list; the address format is checked per chain). On an EVM chain the twin card's button reads "Harvesting on {chain} comes later" and is disabled, because Jupiter is Solana-only (phase 4).
- **Done when:** an Ethereum loser gets Ethereum twins with a correlation and traders figure, like Solana ones.

### Phase 3 — EVM swaps in history and report
- [x] 014's CoinGecko source works per network; the RPC fallback stays Solana-only until an EVM data source is chosen. On EVM, CoinGecko's wallet trades go back to January 2026 (checked on Base), so an EVM history is CoinGecko alone: each network from the end of the year to its start in turn, one network per call. Swaps carry `network`; the swap history CSV has a `network` column; EVM transactions link to Blockscan.
- [x] 015's lots and matching include EVM swaps. Lots are kept per chain: an EVM token is `network:address`, because one address can be a different token on each chain (WETH is `0x4200…0006` on Base and on Optimism). **Changed:** one report per wallet, not a Solana and an EVM wallet together. A transfer from one to the other crosses a bridge, which `/api/transfers` can't see, so its lots couldn't be carried. The other-wallets form shows for Solana wallets only.
- **Done when:** an EVM wallet's history and report load with chain-tagged swaps and FIFO lots. (Changed from "a Solana and an EVM wallet in one report", for the reason above.)

### Phase 4 — harvesting on EVM (separate plan before code)
- [x] Write a separate plan (`018-harvest-on-evm.md`, draft): the aggregator (quote, build, simulate), an EVM wallet connection, gas handling, and token approvals, which Solana doesn't need. These add dependencies, which CLAUDE.md treats as a large change.
- [ ] Same guardrails as Solana: quote first, price impact and token safety checks, the user signs in their own wallet, the server never holds a key.
- **Done when:** the separate plan is approved.

## Risks / open questions
- EVM gas can exceed the tax benefit of a small harvest. The quote must show gas, and warn when it's larger than the estimated tax saved.
- Token approvals are a known attack surface. Approve only the exact amount, never unlimited.
- Judges and users see Harvest as a Solana tool. Lead with Solana, and add chains without making the Solana flow slower or more complex.

## Log
- 2026-12-15: the user asked for the plans to be executed in order; chains defaulted to the 7 EVM networks named above (owner: user can trim the list).
- 2026-12-15: phase 1 done. `npm test` 47/47 (a token is matched on its own network; EVM case; an EVM route). Live, `0xd8dA…6045`: 2 losers, WETH on Base (−$293.09) and on Optimism (−$61.33). The average buy matches CoinGecko's PnL exactly (2,412.95 and 3,125.12), and so does the loss per unit (−$1,044.07 vs −$1,044.05). CoinGecko's own unrealised figure applies it to the net traded 28.2 WETH, but the wallet holds 0.28, the plan 007 difference. Pages one after another took 70 s for this wallet; four at a time with the 500-holding cap, 9.5 s. The Solana wallets are unchanged, except that `FYJh…` now shows 20 losers because pages past the first are read. In the browser, the address pasted on the landing page opens `/w/0x…` with chain badges, at 1280px and 390px.
- 2026-12-15: drafted. EVM PnL and balances, the mixed-network error and the network count checked live.
- 2026-12-15: phase 2 done. Live `/api/twins`:
  - PEPE on Ethereum: categories The Boy's Club and Frog-Themed; twin peipeicoin-vip (Ethereum address), r = 0.45 over 30 days, 56 traders.
  - WETH on Base: cbETH and weETH (both Base addresses), r = 1.00, plus cbBTC, r = 0.89.
  - MEW on Solana: unchanged (popcat r = 0.93 and others).
  - A bad address and an unknown network are refused.
  - In the browser, the Base WETH loser of `0xd8dA…` opens its twins with disabled harvest buttons.
- 2026-12-15: phase 3 done. `npm test` 48/48. A new test walks all 7 networks for an EVM wallet with `fetch` stubbed, checking the order, that swaps are tagged and that there's no RPC stage, plus a cursor round-trip and a bad network index. Live `/api/history`:
  - `0x757a…9ef3`: 1 Base swap in 14 calls (40.9 s, most of it empty windows).
  - `0xaeb5…94cf5`: 2,084 Base swaps in 15 calls (49 s); none without a price.
  - In the browser, the Tax report tab for `0x757a…` builds: 1 WETH disposal, proceeds $30.99, unknown cost (bought before 2026), Form 8949 and the detailed CSV offered, no other-wallets form.
  - ponytail: networks are read one after another; read them in parallel if EVM histories feel slow.
- 2026-12-15: phase 4's plan written as 018 (draft); waiting on the user's approval. Phases 1–3 done.

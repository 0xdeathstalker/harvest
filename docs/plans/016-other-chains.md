# 016 — Other chains

- **Status:** draft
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
- `/onchain/networks` lists 222 networks. Wallet transfers support 16 named networks, including eth, base, bsc, polygon_pos, arbitrum, optimism and avax.
- `/coins/list?include_platform=true` (already cached by Harvest) maps coin ids to token addresses on every platform, so twin search can work per chain.
- Jupiter is Solana-only. EVM swaps need another aggregator.

## Phases

### Phase 1 — EVM losses, read-only
- [ ] Accept an EVM address (`0x…`, checksummed) as well as a Solana one; route `/w/<address>` by format (`web/src/lib/route.ts`, its tests).
- [ ] `src/coingecko.ts`: `walletBalances` and `walletPnl` take a list of networks; one call per VM family.
- [ ] `pickLosers` works unchanged; each loser carries its network. Stablecoin and dust filters apply per chain.
- [ ] The losses table shows a network badge and groups by chain.
- **Done when:** the EVM test wallet shows losers per chain, and the totals match CoinGecko PnL for tokens without transfers.

### Phase 2 — twins per chain
- [ ] `findTwins` takes a network: category members are mapped to that chain's addresses; pools and candles come from that network.
- [ ] Twins must be on the same chain as the loser, since bridging is out of scope.
- **Done when:** an Ethereum loser gets Ethereum twins with a correlation and traders figure, like Solana ones.

### Phase 3 — EVM swaps in history and report
- [ ] 014's CoinGecko source works per network; the RPC fallback stays Solana-only until an EVM data source is chosen.
- [ ] 015's lots and matching include EVM swaps; the report groups by chain and totals across chains.
- **Done when:** a wallet pair (one Solana, one EVM) produces one report with both.

### Phase 4 — harvesting on EVM (separate plan before code)
- [ ] Write a separate plan: the aggregator (quote, build, simulate), an EVM wallet connection, gas handling, and token approvals, which Solana doesn't need. These add dependencies, which CLAUDE.md treats as a large change.
- [ ] Same guardrails as Solana: quote first, price impact and token safety checks, the user signs in their own wallet, the server never holds a key.
- **Done when:** the separate plan is approved.

## Risks / open questions
- EVM gas can exceed the tax benefit of a small harvest. The quote must show gas, and warn when it's larger than the estimated tax saved.
- Token approvals are a known attack surface. Approve only the exact amount, never unlimited.
- Judges and users see Harvest as a Solana tool. Lead with Solana, and add chains without making the Solana flow slower or more complex.

## Log
- 2026-12-15: drafted. EVM PnL and balances, the mixed-network error and the network count checked live.

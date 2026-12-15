# Harvest

**Realise your Solana losses before 31 Dec and keep your market exposure.** Harvest finds the losing positions in a Solana wallet and picks a correlated "twin" token for each one. A single swap from the loser into its twin turns a paper loss into a realised loss, which can offset gains, while you stay in a similar position.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail/) (CoinGecko API × Superteam), Trading & Financial Markets track.

**Live app:** https://harvest-eight-eta.vercel.app · [try it with the public wallet from the screenshots](https://harvest-eight-eta.vercel.app/w/5g1mPDQMYUc7ic4DwaSGHkvgdykbFZsjiswR8eKfdn8E), no wallet connection needed.

**Demo video (2:42):** https://youtu.be/RO2pel5xmGg

> Estimate, not tax advice. Check your jurisdiction.

## Setup

Requires Node 22 (22.18 or later). The server runs TypeScript natively with zero runtime dependencies. The web app is React + Vite + Tailwind with shadcn/ui, in `web/`.

```bash
npm install                 # server dev tools (typescript)
npm --prefix web install    # web app
cp .env.example .env        # add your CoinGecko API key (Analyst plan or above, for wallet endpoints)

npm run build               # build the web app into web/dist
npm start                   # http://localhost:3000 serves the app and the API

# development, two terminals:
npm run dev                 # API on :3000, restarts on change
npm run dev:web             # web app on http://localhost:5173 with hot reload, /api proxied to :3000

npm test                    # node:test checks for the money and maths code
npm run typecheck           # server and web
```

Every wallet has its own link, `/w/<address>`, and can be analysed without connecting it.

## Deployment

The live app runs on Vercel as one project: the Vite build is served from the CDN, and `api/index.ts` runs the same server code as a function (see `vercel.json`).

- Set `COINGECKO_API_KEY` and `SOLANA_RPC_URL` as secrets in the Vercel project. They're only read on the server.
- Deploy with `npx vercel` (private preview) or `npx vercel --prod`.
- A firewall rule limits each IP address to 60 API requests a minute. Swap confirmation isn't limited.

Any Node 22 host also works: `npm run build`, then `npm start`.

## How Coingecko API is used

- `GET /onchain/wallets/{address}/balances`: the wallet's Solana holdings, with current price and value.
- `GET /onchain/wallets/{address}/pnl`: average buy price per token. A token is a loser when its price is below that average. The loss is the held balance × (price − average buy): CoinGecko's own `unrealized_pnl_usd` uses the net traded amount and ignores transfers. When the balance is larger than what the wallet bought, the row is flagged "Partial basis". Realised PnL counts only amounts both bought and sold, at CoinGecko's average prices, without stablecoins: CoinGecko's own total books tokens that were transferred in and then sold as pure profit.
- `GET /coins/markets?category=stablecoins`: excludes stablecoins from the loss candidates.
- `GET /coins/{id}`, `/coins/categories`, `/coins/markets?category=`: the loser's most specific categories, and the top coins in them as twin candidates.
- `GET /coins/list?include_platform=true`: maps candidate coins to their Solana mint.
- `GET /onchain/networks/solana/tokens/{mint}` and `.../{mint}/info`: current price and decimals for the quote's USD values, plus the twin's safety flags.
- `GET /onchain/networks/solana/tokens/{mint}/pools` and `.../pools/{pool}/ohlcv/day`:
  - the most-traded pool for each token, ranked by unique traders
  - 30 days of daily closes, used for the return correlation between the loser and each candidate
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?before_timestamp=`: the market price of both tokens in the minute before each harvest, used for proceeds and received value in the CSV record. If there is no candle within an hour, the field is left empty with a note.
- `GET /exchange_rates`, `/coins/bitcoin/market_chart/range` and `/coins/bitcoin/history`: amounts in your currency (the picker in the header, 80 fiat currencies). Live figures use today's rate. Each record uses the rate nearest its swap: 5-minute points for recent swaps, hourly for older ones, and that day's rate if neither is within an hour. CoinGecko has no direct fiat rates, so every rate is implied by bitcoin's price in both currencies, and labelled that way. The CSV keeps the USD columns and adds the rate, its time, and proceeds, cost basis and realised PnL in your currency, so an accountant can redo the conversion with official rates.

## How Solana is used

- Reads a Solana wallet's holdings and PnL, either from a connected wallet (Phantom, Solflare, Backpack and other Wallet Standard wallets) or a pasted address.
- Swaps loser to twin in one Jupiter transaction, signed only in the user's own wallet. The server builds the unsigned transaction and never holds keys.
- Guardrails run before signing:
  - price impact
  - value received vs CoinGecko market value
  - the twin's mint and freeze authority and honeypot flag, from CoinGecko token info
- Confirmation is polled over Solana RPC (`getSignatureStatuses`), with a Solscan link.
- **Swap history:** the Swap history tab lists every swap the wallet made in the tax year, with both sides priced at the time of the swap and converted to your currency. Swaps since CoinGecko's wallet-trade history begins (17 Nov 2026) come from `GET /onchain/networks/solana/wallets/{address}/trades` at CoinGecko's own trade prices, with routed hops joined into one swap. Older ones are read from Solana RPC (`getSignaturesForAddress`, `getTransaction`) the same way as harvest records, and priced from the 1-minute candle before each swap. Anything that isn't a one-token-for-another swap is listed in the CSV as another transaction, never guessed. Wallets that trade like bots stop at a cap, with a note saying where.
- **Tax report:** the Tax report tab matches every disposal of the year to the purchases it came from, using US rules checked against IRS guidance (FIFO per wallet, short or long term after more than a year, in USD). Open issues come first: unknown costs, unpriced swaps, anomalous prices. Add your other wallets and transfers between them keep their purchase cost and date. Exports: a detailed CSV with a link to each transaction, a CSV with Form 8949's columns, and a print view. It's an estimate until a tax professional has reviewed it.
- **Other chains (read-only):** paste an EVM address (Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain, Avalanche) to see losses per chain, twins on the same chain, the swap history and the tax report. Harvesting itself is Solana-only for now.
- **Liquidity moves:** the Tax report tab lists adds and removes on PumpSwap and Meteora DAMM v2, each token priced at the time, for review. They're not counted as gains or losses, since their treatment varies by country.
- **Harvest record:** after confirmation the server reads the transaction from Solana RPC (`getTransaction`) and takes the amounts actually swapped from the wallet's balance changes, not the quote. Past swaps can be added by signature. The log downloads as a CSV.

## Screenshots

Live data for a public, high-volume Solana wallet, captured from the live app on 14 Dec 2026. No mocked numbers.

**Harvestable losses and estimated tax saved**
![Summary cards and the table of losing positions](docs/screenshots/02-summary.png)

**Twins ranked by 30-day return correlation**
![Three twin candidates for PENGU with their correlation](docs/screenshots/03-twins.png)

**Quote with guardrails, before anything is signed**
![Harvest drawer for PENGU into MEW with all checks passed](docs/screenshots/04-quote.png)

**A swap Harvest blocks: 11% price impact**
![Harvest drawer for Fartcoin into GOAT, blocked as too risky](docs/screenshots/05-quote-blocked.png)

**Harvest log, built from the confirmed transaction and exported as CSV** (here, a past swap added by its signature)
![Harvest log with one record and the Download CSV button](docs/screenshots/06-log.png)

More: [connect screen](docs/screenshots/01-connect.png), [mobile](docs/screenshots/07-mobile.png).

---

Data by [Coingecko API](https://www.coingecko.com/en/api).

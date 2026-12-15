import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";

const BASE = "https://pro-api.coingecko.com/api/v3";
const CACHE_DIR = process.env.VERCEL ? `${tmpdir()}/coingecko` : ".cache/coingecko"; // Vercel's disk is read-only except the temp folder

// GET a CoinGecko Pro endpoint. `ttlSec` > 0 caches the response on disk for that long
// (saves rate limit for slow-changing data: coin list, categories, daily candles).
export async function cgGet(path: string, ttlSec = 0): Promise<any> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY missing (copy .env.example to .env)");

  const file = `${CACHE_DIR}/${createHash("sha1").update(path).digest("hex")}.json`;
  if (ttlSec > 0) {
    try {
      if (Date.now() - (await stat(file)).mtimeMs < ttlSec * 1000) return JSON.parse(await readFile(file, "utf8"));
    } catch {}
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": key } });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path.split("?")[0]}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    if (ttlSec > 0) {
      // The answer is already here: a full or read-only disk must not fail the request.
      await mkdir(CACHE_DIR, { recursive: true })
        .then(() => writeFile(file, JSON.stringify(json)))
        .catch((e) => console.warn("CoinGecko cache not written:", e.message));
    }
    return json;
  }
  throw new Error(`CoinGecko rate limit on ${path.split("?")[0]}`);
}

const HOUR = 3600;
const DAY = 24 * HOUR;

// Chains (plan 016). CoinGecko's wallet endpoints take EVM networks together, Solana on its own.
// ponytail: a fixed list of the 7 EVM networks CoinGecko's wallet endpoints name; more are a config change.
export const EVM_NETWORKS = ["eth", "base", "arbitrum", "optimism", "polygon_pos", "bsc", "avax"];
// Onchain network id -> asset platform id in /coins/list (checked 15 Dec 2026 via /onchain/networks).
export const PLATFORM: Record<string, string> = {
  solana: "solana", eth: "ethereum", base: "base", arbitrum: "arbitrum-one", optimism: "optimistic-ethereum",
  polygon_pos: "polygon-pos", bsc: "binance-smart-chain", avax: "avalanche",
};
export const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isEvm = (wallet: string) => EVM_ADDRESS.test(wallet);
const networksOf = (wallet: string) => (isEvm(wallet) ? EVM_NETWORKS.join(",") : "solana");
// EVM addresses are case-insensitive: CoinGecko returns them lower-case. Solana's are case-sensitive.
export const tokenKey = (network: string, address: string) => `${network} ${network === "solana" ? address : address.toLowerCase()}`;

// Pages of a wallet endpoint, four at a time, until a short page, `enough` says stop, or `max` pages.
// One page after another took 70 s for a wallet with thousands of tokens, past Vercel's 60 s limit.
async function pages<T>(path: string, list: (json: any) => T[], size: number, max: number, enough: (page: T[]) => boolean = () => false): Promise<T[]> {
  const out: T[] = [];
  for (let p = 1; p <= max; p += 4) {
    const batch = await Promise.all([p, p + 1, p + 2, p + 3].filter((n) => n <= max).map(async (n) => list(await cgGet(`${path}&page=${n}`))));
    for (const page of batch) {
      out.push(...page);
      if (page.length < size || enough(page)) return out;
    }
  }
  return out;
}

export type Holding = {
  network: string;
  mint: string;
  symbol: string;
  name: string;
  coinId: string | null;
  balance: number;
  balanceRaw: string; // integer string in base units; use for swap amounts
  priceUsd: number;
  valueUsd: number;
};

// 50 holdings a page, most valuable first (checked 15 Dec 2026): stop once a page ends below `minValueUsd`.
// ponytail: at most the 500 most valuable holdings (10 pages at about 1.7 s each); a loser below them is smaller than all of them.
export async function walletBalances(wallet: string, minValueUsd = 0): Promise<Holding[]> {
  const rows = await pages(`/onchain/wallets/${wallet}/balances?networks=${networksOf(wallet)}`, (j) => j.data?.attributes?.balances ?? [], 50, 10,
    (page: any[]) => Number(page.at(-1)?.value_usd ?? 0) < minValueUsd);
  return rows.map((b: any) => ({
    network: b.network ?? "solana",
    mint: b.address,
    symbol: b.symbol,
    name: b.name,
    coinId: b.coingecko_coin_id ?? null,
    balance: Number(b.balance),
    balanceRaw: String(b.balance_raw),
    priceUsd: Number(b.price_usd),
    valueUsd: Number(b.value_usd),
  }));
}

// bought and sold are token amounts through trades; transfers in/out are not counted.
export type TokenPnl = { network: string; mint: string; bought: number; sold: number; avgBuyUsd: number | null; avgSellUsd: number | null };

// CoinGecko's own realised and unrealised totals are deliberately not returned: both mishandle transfers (plans 007, 008).
// 100 tokens a page (checked 15 Dec 2026). ponytail: at most 20 pages (2,000 tokens); a held token past that has no average buy, so it isn't shown as a loser.
export async function walletPnl(wallet: string): Promise<TokenPnl[]> {
  const rows = await pages(`/onchain/wallets/${wallet}/pnl?networks=${networksOf(wallet)}`, (j) => j.data?.attributes?.token_stats ?? [], 100, 20);
  return rows.map((t: any) => ({
    network: t.network ?? "solana",
    mint: t.address,
    bought: Number(t.total_buy_token_amount ?? 0),
    sold: Number(t.total_sell_token_amount ?? 0),
    avgBuyUsd: t.average_buy_price_usd == null ? null : Number(t.average_buy_price_usd),
    avgSellUsd: t.average_sell_price_usd == null ? null : Number(t.average_sell_price_usd),
  }));
}

// CoinGecko ids of all coins in the "stablecoins" category.
export async function stablecoinIds(): Promise<Set<string>> {
  const coins = await cgGet(`/coins/markets?vs_currency=usd&category=stablecoins&per_page=250`, DAY);
  return new Set(coins.map((c: any) => c.id));
}

// coin id -> token address on one network, for every coin listed there.
const byNetwork = new Map<string, Map<string, string>>();
export async function addressById(network: string): Promise<Map<string, string>> {
  if (!byNetwork.has(network)) {
    const platform = PLATFORM[network];
    const list = await cgGet(`/coins/list?include_platform=true`, DAY);
    byNetwork.set(network, new Map(list.filter((c: any) => platform && c.platforms?.[platform]).map((c: any) => [c.id, network === "solana" ? c.platforms[platform] : c.platforms[platform].toLowerCase()])));
  }
  return byNetwork.get(network)!;
}
export const solanaMintById = () => addressById("solana");

export async function coinCategories(coinId: string): Promise<string[]> {
  const coin = await cgGet(
    `/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
    DAY,
  );
  return coin.categories ?? [];
}

// category name -> { id, marketCap }. Smaller market cap = more specific category.
export async function categoryIndex(): Promise<Map<string, { id: string; marketCap: number }>> {
  const cats = await cgGet(`/coins/categories`, DAY);
  return new Map(cats.map((c: any) => [c.name, { id: c.id, marketCap: Number(c.market_cap ?? 0) }]));
}

// Top coins by market cap in a category.
export async function categoryCoins(categoryId: string, perPage = 30): Promise<string[]> {
  const coins = await cgGet(`/coins/markets?vs_currency=usd&category=${categoryId}&per_page=${perPage}`, HOUR);
  return coins.map((c: any) => c.id);
}

export type Pool = { address: string; traders24h: number; reserveUsd: number; createdAt: number };

// Most-traded pool for a token. Ranked by unique traders, never reserve_in_usd:
// fake pools report $1B+ reserves with no trades (verified 12 Dec).
export async function topPool(mint: string, network = "solana"): Promise<Pool | null> {
  const json = await cgGet(`/onchain/networks/${network}/tokens/${mint}/pools?page=1`, HOUR);
  const pools: Pool[] = (json.data ?? []).map((p: any) => {
    const tx = p.attributes.transactions?.h24 ?? {};
    return {
      address: p.attributes.address,
      traders24h: (tx.buyers ?? 0) + (tx.sellers ?? 0),
      reserveUsd: Number(p.attributes.reserve_in_usd ?? 0),
      createdAt: Date.parse(p.attributes.pool_created_at) / 1000,
    };
  });
  return pools.sort((a, b) => b.traders24h - a.traders24h)[0] ?? null;
}

// Daily [timestamp, close] for `mint` on its top pool, oldest first. Days without trades are absent.
export async function dailyCloses(mint: string, days = 31, network = "solana"): Promise<[number, number][]> {
  const pool = await topPool(mint, network);
  if (!pool) return [];
  const json = await cgGet(
    `/onchain/networks/${network}/pools/${pool.address}/ohlcv/day?limit=${days}&token=${mint}&currency=usd`,
    HOUR,
  );
  const list: number[][] = json.data?.attributes?.ohlcv_list ?? [];
  return list.map((c) => [c[0], c[4]] as [number, number]).reverse();
}

// 1-minute candles [t, o, h, l, c, v] for `mint` on its top pool, ending before the minute of `ts`.
export async function minuteCandlesBefore(mint: string, ts: number, limit = 5): Promise<number[][]> {
  const pool = await topPool(mint);
  if (!pool) return [];
  const before = ts - (ts % 60) - 1; // before_timestamp is inclusive; exclude the swap's own minute
  const json = await cgGet(
    `/onchain/networks/solana/pools/${pool.address}/ohlcv/minute?before_timestamp=${before}&limit=${limit}&token=${mint}&currency=usd`,
    DAY, // a past minute never changes
  );
  return json.data?.attributes?.ohlcv_list ?? [];
}

// mint -> symbol, 30 tokens per call. Tokens CoinGecko doesn't know are missing from the map.
export async function tokenSymbols(mints: string[], network = "solana"): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(mints)].sort();
  for (let i = 0; i < unique.length; i += 30) {
    const json = await cgGet(`/onchain/networks/${network}/tokens/multi/${unique.slice(i, i + 30).join(",")}`, DAY);
    for (const t of json.data ?? []) if (t.attributes?.address && t.attributes.symbol) out.set(t.attributes.address, t.attributes.symbol);
  }
  return out;
}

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

export type Holding = {
  mint: string;
  symbol: string;
  name: string;
  coinId: string | null;
  balance: number;
  balanceRaw: string; // integer string in base units; use for swap amounts
  priceUsd: number;
  valueUsd: number;
};

export async function walletBalances(wallet: string): Promise<Holding[]> {
  const json = await cgGet(`/onchain/wallets/${wallet}/balances?networks=solana`);
  return (json.data?.attributes?.balances ?? []).map((b: any) => ({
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
export type TokenPnl = { mint: string; bought: number; sold: number; avgBuyUsd: number | null; avgSellUsd: number | null };

// CoinGecko's own realised and unrealised totals are deliberately not returned: both mishandle transfers (plans 007, 008).
export async function walletPnl(wallet: string): Promise<TokenPnl[]> {
  const a = (await cgGet(`/onchain/wallets/${wallet}/pnl?networks=solana`)).data?.attributes ?? {};
  return (a.token_stats ?? []).map((t: any) => ({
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

// coin id -> Solana mint, for every coin listed on Solana.
let solanaMints: Map<string, string> | undefined;
export async function solanaMintById(): Promise<Map<string, string>> {
  if (!solanaMints) {
    const list = await cgGet(`/coins/list?include_platform=true`, DAY);
    solanaMints = new Map(list.filter((c: any) => c.platforms?.solana).map((c: any) => [c.id, c.platforms.solana]));
  }
  return solanaMints;
}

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
export async function topPool(mint: string): Promise<Pool | null> {
  const json = await cgGet(`/onchain/networks/solana/tokens/${mint}/pools?page=1`, HOUR);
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
export async function dailyCloses(mint: string, days = 31): Promise<[number, number][]> {
  const pool = await topPool(mint);
  if (!pool) return [];
  const json = await cgGet(
    `/onchain/networks/solana/pools/${pool.address}/ohlcv/day?limit=${days}&token=${mint}&currency=usd`,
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
export async function tokenSymbols(mints: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(mints)].sort();
  for (let i = 0; i < unique.length; i += 30) {
    const json = await cgGet(`/onchain/networks/solana/tokens/multi/${unique.slice(i, i + 30).join(",")}`, DAY);
    for (const t of json.data ?? []) if (t.attributes?.address && t.attributes.symbol) out.set(t.attributes.address, t.attributes.symbol);
  }
  return out;
}

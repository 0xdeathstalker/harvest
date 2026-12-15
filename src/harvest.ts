import {
  walletBalances, walletPnl, stablecoinIds, addressById, coinCategories, categoryIndex, categoryCoins, topPool,
  dailyCloses, tokenKey, type Holding, type TokenPnl,
} from "./coingecko.ts";

export const MIN_VALUE_USD = 0.1; // ignore dust positions
export const MIN_OVERLAP_DAYS = 14; // minimum shared daily returns for a correlation to count
export const MIN_TWIN_TRADERS_24H = 50; // a twin must be liquid enough to actually buy into

// basisPartial: more is held than was bought through trades, so part of the balance came by transfer and
// CoinGecko's average buy may not reflect its cost. Flagged, never estimated.
export type Loser = Holding & { lossUsd: number; avgBuyUsd: number; basisPartial: boolean };

// Pure: holdings priced below CoinGecko's average buy, stablecoins and dust excluded. Biggest loss first.
// Loss is on the balance actually held: balance × (price − average buy). Not CoinGecko's unrealized_pnl_usd,
// which uses the net traded amount and ignores transfers (plan 007).
export function pickLosers(holdings: Holding[], pnl: TokenPnl[], stables: Set<string>): Loser[] {
  const byToken = new Map(pnl.map((p) => [tokenKey(p.network, p.mint), p]));
  const losers: Loser[] = [];
  for (const h of holdings) {
    const p = byToken.get(tokenKey(h.network, h.mint));
    const avgBuyUsd = p?.avgBuyUsd;
    if (!p || avgBuyUsd == null || !(h.priceUsd < avgBuyUsd)) continue;
    if (h.valueUsd < MIN_VALUE_USD) continue;
    if (h.coinId && stables.has(h.coinId)) continue;
    const basisPartial = h.balance > (p.bought - p.sold) * 1.01;
    losers.push({ ...h, lossUsd: h.balance * (h.priceUsd - avgBuyUsd), avgBuyUsd, basisPartial });
  }
  return losers.sort((a, b) => a.lossUsd - b.lossUsd);
}

// Pure: realised PnL on tokens that were both bought and sold, stablecoins excluded (plan 008).
// Where a wallet sold more than it bought, CoinGecko books the extra (transferred-in) tokens as pure profit;
// here they are left out, and `partial` counts those tokens.
// stableKeys: tokenKey(network, address) of every stablecoin.
export function realisedPnl(pnl: TokenPnl[], stableKeys: Set<string>): { usd: number; partial: number } {
  let usd = 0;
  let partial = 0;
  for (const t of pnl) {
    if (stableKeys.has(tokenKey(t.network, t.mint))) continue;
    if (t.sold > t.bought * 1.01) partial++;
    if (t.avgBuyUsd != null && t.avgSellUsd != null) usd += Math.min(t.bought, t.sold) * (t.avgSellUsd - t.avgBuyUsd);
  }
  return { usd, partial };
}

export async function findLosers(wallet: string) {
  const [holdings, pnl, stables] = await Promise.all([walletBalances(wallet, MIN_VALUE_USD), walletPnl(wallet), stablecoinIds()]);
  const losers = pickLosers(holdings, pnl, stables);
  // PnL rows carry no coin id: stablecoins are matched by their address on each network the wallet traded on.
  const networks = [...new Set(pnl.map((p) => p.network))];
  const stableKeys = new Set<string>();
  for (const n of networks) {
    const ids = await addressById(n);
    for (const id of stables) if (ids.has(id)) stableKeys.add(tokenKey(n, ids.get(id)!));
  }
  const realised = realisedPnl(pnl, stableKeys);
  return {
    wallet,
    realizedPnlUsd: realised.usd, // gains a harvested loss could offset
    realizedPartial: realised.partial,
    harvestableLossUsd: losers.reduce((s, l) => s + l.lossUsd, 0),
    losers,
  };
}

// Pure: Pearson correlation of daily log returns over the days both series traded.
// Returns null when fewer than MIN_OVERLAP_DAYS returns overlap: never guess.
export function returnCorrelation(a: [number, number][], b: [number, number][]): { r: number; n: number } | null {
  const returns = (s: [number, number][]) => {
    const m = new Map<number, number>();
    for (let i = 1; i < s.length; i++) {
      // only consecutive calendar days, so a gap doesn't become one big fake return
      if (s[i][0] - s[i - 1][0] === 86400 && s[i - 1][1] > 0 && s[i][1] > 0) m.set(s[i][0], Math.log(s[i][1] / s[i - 1][1]));
    }
    return m;
  };
  const ra = returns(a);
  const rb = returns(b);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [t, x] of ra) if (rb.has(t)) (xs.push(x), ys.push(rb.get(t)!));
  const n = xs.length;
  if (n < MIN_OVERLAP_DAYS) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  return { r: sxy / Math.sqrt(sxx * syy), n };
}

export type Twin = { coinId: string; mint: string; correlation: number; days: number; pool: string; poolTraders24h: number };

// Candidate twins: top coins of the loser's 2 most specific CoinGecko categories that trade on Solana.
// Ranked by return correlation with the loser over the last ~30 days.
// Twins are on the loser's own chain (plan 016): bridging is out of scope, so a twin elsewhere couldn't be bought in one step.
export async function findTwins(loser: { mint: string; coinId: string | null; network?: string }, limit = 3) {
  const network = loser.network ?? "solana";
  if (!loser.coinId) return { categories: [], twins: [] as Twin[], note: "Token has no CoinGecko coin id, so no category to match." };

  const [cats, index, mints, stables, loserCloses] = await Promise.all([
    coinCategories(loser.coinId), categoryIndex(), addressById(network), stablecoinIds(), dailyCloses(loser.mint, 31, network),
  ]);
  // ponytail: "most specific" = smallest category market cap; may pick a niche theme over a better peer group.
  const picked = cats
    .map((name) => ({ name, ...index.get(name) }))
    .filter((c): c is { name: string; id: string; marketCap: number } => !!c.id && (c.marketCap ?? 0) > 0)
    .sort((a, b) => a.marketCap - b.marketCap)
    .slice(0, 2);

  const candidates = new Set<string>();
  for (const c of picked) for (const id of await categoryCoins(c.id)) candidates.add(id);
  candidates.delete(loser.coinId);

  const measure = async (id: string): Promise<Twin | null> => {
    const mint = mints.get(id);
    if (!mint || stables.has(id) || mint.toLowerCase() === loser.mint.toLowerCase()) return null;
    const corr = returnCorrelation(loserCloses, await dailyCloses(mint, 31, network));
    if (!corr) return null;
    const pool = (await topPool(mint, network))!;
    // ponytail: unique-trader count as the liquidity bar; swap price impact check comes with the Jupiter quote.
    if (pool.traders24h < MIN_TWIN_TRADERS_24H) return null;
    return { coinId: id, mint, correlation: corr.r, days: corr.n, pool: pool.address, poolTraders24h: pool.traders24h };
  };
  const twins: Twin[] = [];
  const ids = [...candidates].slice(0, 20);
  // Five at a time: much faster than one by one, without a burst that trips CoinGecko's rate limit.
  for (let i = 0; i < ids.length; i += 5)
    for (const t of await Promise.all(ids.slice(i, i + 5).map(measure))) if (t) twins.push(t);
  twins.sort((a, b) => b.correlation - a.correlation);
  return {
    categories: picked.map((c) => c.name),
    twins: twins.slice(0, limit),
    note: twins.length ? null : "No candidate had enough shared trading days to measure correlation.",
  };
}

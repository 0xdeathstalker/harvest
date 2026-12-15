// Exchange rates from US dollars to the user's currency (plan 013).
// CoinGecko has no direct fiat-to-fiat rate, so every rate is implied by bitcoin's price in
// both currencies: (BTC in EUR) / (BTC in USD). Label it that way wherever it's shown.
import { cgGet } from "./coingecko.ts";

const HOUR = 3600;
export const MAX_RATE_AGE_SEC = HOUR; // a swap's rate must come from within an hour of it
export const RATE_SOURCE = "CoinGecko, implied by BTC prices";

export type Currency = { code: string; name: string; unit: string; perUsd: number };
export type Rate = { currency: string; rate: number; timeUtc: number; source: string };

// Pure: fiat currencies with their live rate per US dollar, from /exchange_rates (BTC-denominated).
export function fiatPerUsd(rates: Record<string, { name: string; unit: string; value: number; type: string }>): Currency[] {
  const usd = rates.usd?.value;
  if (!usd) throw new Error("CoinGecko exchange rates have no USD rate");
  return Object.entries(rates)
    .filter(([, r]) => r.type === "fiat" && r.value > 0)
    .map(([code, r]) => ({ code, name: r.name, unit: r.unit, perUsd: r.value / usd }));
}

// Pure: the [ms, value] point closest to `ts` (seconds), or null when it's over `maxAge` away.
export function nearest(points: [number, number][], ts: number, maxAge = MAX_RATE_AGE_SEC): [number, number] | null {
  let best: [number, number] | null = null;
  for (const p of points) if (!best || Math.abs(p[0] / 1000 - ts) < Math.abs(best[0] / 1000 - ts)) best = p;
  return best && Math.abs(best[0] / 1000 - ts) <= maxAge ? best : null;
}

export async function currencies(): Promise<Currency[]> {
  return fiatPerUsd((await cgGet("/exchange_rates", 300)).rates);
}

// BTC prices around `ts`: 5-minute points for recent dates, hourly for older ones (checked 15 Dec 2026).
async function btcAround(currency: string, ts: number): Promise<[number, number][]> {
  const old = Date.now() / 1000 - ts > 2 * HOUR; // past windows don't change: cache them for a month
  const json = await cgGet(`/coins/bitcoin/market_chart/range?vs_currency=${currency}&from=${ts - HOUR}&to=${ts + HOUR}`, old ? 30 * 24 * HOUR : 60);
  return json?.prices ?? [];
}

// US dollars to `currency` at `ts` (UTC seconds). Falls back to that day's BTC snapshot when no
// point is within an hour; null when neither exists. Never guesses.
export async function usdTo(currency: string, ts: number): Promise<Rate | null> {
  if (currency === "usd") return { currency, rate: 1, timeUtc: ts, source: "USD" };
  const [cur, usd] = await Promise.all([btcAround(currency, ts), btcAround("usd", ts)]);
  const c = nearest(cur, ts), u = nearest(usd, ts);
  if (c && u && u[1] > 0) return { currency, rate: c[1] / u[1], timeUtc: Math.round(c[0] / 1000), source: RATE_SOURCE };

  const d = new Date(ts * 1000);
  const date = `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
  const day = await cgGet(`/coins/bitcoin/history?date=${date}&localization=false`, 30 * 24 * HOUR).catch(() => null);
  const price = day?.market_data?.current_price;
  if (!price?.[currency] || !price.usd) return null;
  return { currency, rate: price[currency] / price.usd, timeUtc: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000, source: `${RATE_SOURCE} (daily)` };
}

// USD to `currency` at many times at once (a swap history), from hourly BTC prices fetched in 30-day
// blocks, so pages of the same history share cached blocks. Null where no point is within an hour.
const BLOCK = 30 * 24 * HOUR;
export async function usdRates(currency: string, times: number[]): Promise<Map<number, Rate | null>> {
  const out = new Map<number, Rate | null>();
  if (currency === "usd") {
    for (const t of times) out.set(t, { currency, rate: 1, timeUtc: t, source: "USD" });
    return out;
  }
  const series = async (cur: string, block: number) => {
    const from = block * BLOCK - HOUR, to = (block + 1) * BLOCK + HOUR; // over a day and under 90: hourly points
    const settled = Date.now() / 1000 - to > 2 * HOUR;
    const json = await cgGet(`/coins/bitcoin/market_chart/range?vs_currency=${cur}&from=${from}&to=${Math.min(to, Math.floor(Date.now() / 1000))}`, settled ? 30 * 24 * HOUR : 300);
    return (json?.prices ?? []) as [number, number][];
  };
  const blocks = [...new Set(times.map((t) => Math.floor(t / BLOCK)))];
  const data = new Map(await Promise.all(blocks.map(async (b) => [b, await Promise.all([series(currency, b), series("usd", b)])] as const)));
  for (const t of times) {
    const [cur, usd] = data.get(Math.floor(t / BLOCK))!;
    const c = nearest(cur, t), u = nearest(usd, t);
    out.set(t, c && u && u[1] > 0 ? { currency, rate: c[1] / u[1], timeUtc: Math.round(c[0] / 1000), source: RATE_SOURCE } : null);
  }
  return out;
}

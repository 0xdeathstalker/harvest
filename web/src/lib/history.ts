import type { HistorySwap } from "./api.ts"

const value = (amount: number, price: number | null) =>
  price == null ? null : amount * price
const inCurrency = (usd: number | null, s: HistorySwap) =>
  usd == null || !s.fx ? null : usd * s.fx.rate

// Pure: CSV rows for a swap history, one per swap, then one per transaction that wasn't a swap,
// so nothing read from the chain silently disappears. Values in USD and in `currency` at each swap's rate.
export function historyRows(
  swaps: HistorySwap[],
  skipped: string[],
  currency: string
) {
  const rows: Record<string, unknown>[] = swaps.map((s) => {
    const soldUsd = value(s.sold.amount, s.sold.priceUsd)
    const receivedUsd = value(s.received.amount, s.received.priceUsd)
    const notes = [
      s.sold.priceUsd == null &&
        `No CoinGecko price for ${s.sold.symbol ?? s.sold.mint} within 1h before the swap`,
      s.received.priceUsd == null &&
        `No CoinGecko price for ${s.received.symbol ?? s.received.mint} within 1h before the swap`,
      s.anomalous && "CoinGecko flagged this trade's price as anomalous",
      !s.fx &&
        currency !== "usd" &&
        `No exchange rate to ${currency.toUpperCase()} near the swap`,
    ].filter(Boolean)
    return {
      date_utc: new Date(s.time * 1000).toISOString(),
      signature: s.signature,
      type: "swap",
      network: s.network ?? "solana",
      sold_symbol: s.sold.symbol,
      sold_mint: s.sold.mint,
      sold_amount: s.sold.amount,
      sold_price_usd_coingecko: s.sold.priceUsd,
      sold_value_usd: soldUsd,
      received_symbol: s.received.symbol,
      received_mint: s.received.mint,
      received_amount: s.received.amount,
      received_price_usd_coingecko: s.received.priceUsd,
      received_value_usd: receivedUsd,
      price_source:
        s.source === "coingecko"
          ? "CoinGecko trade price"
          : "CoinGecko 1-minute candle before the swap",
      currency,
      fx_rate_usd_to_currency: s.fx?.rate ?? null,
      sold_value_in_currency: inCurrency(soldUsd, s),
      received_value_in_currency: inCurrency(receivedUsd, s),
      notes: notes.join("; "),
    }
  })
  const cols = rows[0] ? Object.keys(rows[0]) : []
  for (const signature of skipped)
    rows.push({
      ...Object.fromEntries(cols.map((c) => [c, null])),
      signature,
      type: "not a swap",
      currency,
      notes:
        "Not a one-token-for-another swap (a transfer, or several tokens at once)",
    })
  return rows
}

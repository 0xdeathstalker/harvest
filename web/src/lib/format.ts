// Display currency: amounts are kept in USD and converted only here (plan 013).
export type Fx = { code: string; perUsd: number }
export const USD: Fx = { code: "usd", perUsd: 1 }

const fmts = new Map<string, Intl.NumberFormat>()
const fmt = (code: string, digits?: { min: number; max: number }) => {
  const key = code + (digits ? `:${digits.min}:${digits.max}` : "")
  let f = fmts.get(key)
  if (!f) {
    // No fraction options = the currency's own (2 for USD and EUR, 0 for JPY).
    f = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      ...(digits && {
        minimumFractionDigits: digits.min,
        maximumFractionDigits: digits.max,
      }),
    })
    fmts.set(key, f)
  }
  return f
}

// Money: $1,234.56 / €1,149.30. Signed adds an explicit + for gains; losses always show a true minus sign.
export function money(
  v: number | null | undefined,
  fx: Fx = USD,
  { signed = false } = {}
): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const s = fmt(fx.code).format(Math.abs(v * fx.perUsd))
  if (v < 0) return `−${s}`
  return signed && v > 0 ? `+${s}` : s
}

// Amounts in US dollars whatever the display currency.
export const usd = (
  v: number | null | undefined,
  opts: { signed?: boolean } = {}
) => money(v, USD, opts)

// A record's money in the currency it was made in, at its own swap-time rate. Records without a rate show USD.
export function recordMoney(
  r: { currency?: string; fx_rate_usd_to_currency?: number | null },
  v: number | null | undefined,
  opts: { signed?: boolean } = {}
): string {
  return r.currency && r.fx_rate_usd_to_currency != null
    ? money(v, { code: r.currency, perUsd: r.fx_rate_usd_to_currency }, opts)
    : usd(v, opts)
}

// Unit prices: small tokens need more decimals ($0.026203), large ones fewer ($57.62).
export function price(v: number | null | undefined, fx: Fx = USD): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const x = v * fx.perUsd
  const max = x >= 1 ? 2 : x >= 0.01 ? 6 : 8
  return fmt(fx.code, { min: Math.min(max, 2), max }).format(x)
}

// Token amounts: 95,318.65 / 1.1564 / 0.00012345.
export function amount(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const a = Math.abs(v)
  const opts =
    a >= 1000
      ? { maximumFractionDigits: 2 }
      : a >= 1
        ? { maximumFractionDigits: 4 }
        : { maximumSignificantDigits: 4 }
  return v.toLocaleString("en-US", opts)
}

const compactFmt = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
})

// Table cells: 56.28B from a million up, otherwise the full amount. Show amount() alongside (e.g. as a title).
export function compactAmount(v: number | null | undefined): string {
  return v != null && Number.isFinite(v) && Math.abs(v) >= 1e6
    ? compactFmt.format(v)
    : amount(v)
}

export function pct(
  v: number | null | undefined,
  { signed = false, digits = 2 } = {}
): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const s = Math.abs(v).toFixed(digits) + "%"
  if (v < 0) return `−${s}`
  return signed && v > 0 ? `+${s}` : s
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

export function correlationLabel(r: number): string {
  if (r >= 0.8) return "Moves very closely"
  if (r >= 0.6) return "Moves closely"
  return "Loosely related"
}

// Whole days left until the tax year closes (31 Dec, 23:59:59 local time).
export function daysLeftInYear(now = new Date()): number {
  const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59)
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000))
}

export const initials = (symbol: string) =>
  symbol
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 2)
    .toUpperCase() || "?"

// EVM hashes go to Blockscan, which finds the transaction on any chain.
export const solscanTx = (signature: string) =>
  signature.startsWith("0x")
    ? `https://blockscan.com/tx/${signature}`
    : `https://solscan.io/tx/${signature}`

const NETWORKS: Record<string, string> = {
  solana: "Solana",
  eth: "Ethereum",
  base: "Base",
  arbitrum: "Arbitrum",
  optimism: "Optimism",
  polygon_pos: "Polygon",
  bsc: "BNB Chain",
  avax: "Avalanche",
}
export const networkName = (id: string) => NETWORKS[id] ?? id

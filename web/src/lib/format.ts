const usdFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Money: $1,234.56. Signed adds an explicit + for gains; losses always show a true minus sign.
export function usd(v: number | null | undefined, { signed = false } = {}): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const s = usdFmt.format(Math.abs(v))
  if (v < 0) return `−${s}`
  return signed && v > 0 ? `+${s}` : s
}

// Unit prices: small tokens need more decimals ($0.026203), large ones fewer ($57.62).
export function price(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const digits = v >= 1 ? 2 : v >= 0.01 ? 6 : 8
  return "$" + v.toLocaleString("en-US", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })
}

// Token amounts: 95,318.65 / 1.1564 / 0.00012345.
export function amount(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—"
  const a = Math.abs(v)
  const opts = a >= 1000 ? { maximumFractionDigits: 2 } : a >= 1 ? { maximumFractionDigits: 4 } : { maximumSignificantDigits: 4 }
  return v.toLocaleString("en-US", opts)
}

const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 })

// Table cells: 56.28B from a million up, otherwise the full amount. Show amount() alongside (e.g. as a title).
export function compactAmount(v: number | null | undefined): string {
  return v != null && Number.isFinite(v) && Math.abs(v) >= 1e6 ? compactFmt.format(v) : amount(v)
}

export function pct(v: number | null | undefined, { signed = false, digits = 2 } = {}): string {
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

export const initials = (symbol: string) => symbol.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "?"

export const solscanTx = (signature: string) => `https://solscan.io/tx/${signature}`

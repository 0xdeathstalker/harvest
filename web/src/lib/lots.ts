import type { HarvestRecord, HistorySwap, Move } from "./api.ts"

// A swap is two events: a disposal of what was sold and an acquisition of what was received, both at one
// value: what was received (its market value at the swap), else what was sold, in the report's currency at
// the swap's exchange rate. null = no price for either side, or no rate: never guessed.
export type TaxEvent = {
  kind: "acquire" | "dispose" | "move"
  wallet: string // the wallet it happened in; for a move, the sender
  to?: string // a move's receiving wallet
  mint: string
  symbol: string | null
  amount: number
  value: number | null
  time: number // UTC seconds
  signature: string
}

export function swapValueUsd(s: HistorySwap): number | null {
  if (s.received.priceUsd != null)
    return s.received.amount * s.received.priceUsd
  if (s.sold.priceUsd != null) return s.sold.amount * s.sold.priceUsd
  return null
}

// Pure: the events of a list of swaps (any order), oldest first; a disposal before the acquisition of the same swap.
// usd: value in US dollars (a US report), else in the currency the swaps were loaded in.
export function taxEvents(
  swaps: HistorySwap[],
  usd = false,
  wallet = ""
): TaxEvent[] {
  const out: TaxEvent[] = []
  for (const s of [...swaps].sort((a, b) => a.time - b.time)) {
    const valueUsd = swapValueUsd(s)
    const value =
      valueUsd == null
        ? null
        : usd
          ? valueUsd
          : s.fx
            ? valueUsd * s.fx.rate
            : null
    const ev = (kind: TaxEvent["kind"], l: HistorySwap["sold"]): TaxEvent => ({
      kind,
      wallet,
      // EVM: "network:address", since one address can be a different token on each chain (WETH on Base and Optimism)
      mint: s.network ? `${s.network}:${l.mint.toLowerCase()}` : l.mint,
      symbol: l.symbol,
      amount: l.amount,
      value,
      time: s.time,
      signature: s.signature,
    })
    out.push(ev("dispose", s.sold), ev("acquire", s.received))
  }
  return out
}

// A transfer between two of the user's wallets (from /api/transfers). Not a disposal: under per-wallet
// tracking the units keep their cost and acquisition date in the receiving wallet.
export const moveEvent = (m: Move, symbol: string | null = null): TaxEvent => ({
  kind: "move",
  wallet: m.from,
  to: m.to,
  mint: m.mint,
  symbol,
  amount: m.amount,
  value: null,
  time: m.time,
  signature: m.signature,
})

// Pure: events of several wallets in time order (stable, so a swap's disposal stays before its acquisition).
export const mergeEvents = (...lists: TaxEvent[][]) =>
  lists.flat().sort((a, b) => a.time - b.time)

// One row per disposal and lot it was matched to, like a line of IRS Form 8949. lot = null: an unknown-cost
// lot, bought before the year or received by transfer (014 doesn't read transfer amounts). Its cost is
// unknown, never zero, and the report lists it as an open issue.
export type GainRow = {
  wallet: string
  signature: string
  time: number
  mint: string
  symbol: string | null
  amount: number
  proceeds: number | null
  lot: { signature: string; time: number } | null
  cost: number | null
  gain: number | null
  term: "short" | "long" | "unknown"
}

// signature null: an unknown-cost lot (bought before the year, or received from outside the user's wallets).
type Lot = {
  amount: number
  value: number | null
  time: number
  signature: string | null
}
const EPS = 1e-9 // amounts are floats from decimals; leftovers smaller than this share of a lot are rounding

// More than one year, counting from the day after acquisition (IRS FAQ Q6): sold after the anniversary date.
// ponytail: UTC calendar dates, not the taxpayer's time zone; a lot bought on 29 Feb has its anniversary on 1 Mar.
export function isLongTerm(acquired: number, disposed: number): boolean {
  const a = new Date(acquired * 1000)
  const anniversary = Date.UTC(
    a.getUTCFullYear() + 1,
    a.getUTCMonth(),
    a.getUTCDate()
  )
  const d = new Date(disposed * 1000)
  return (
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) > anniversary
  )
}

const share = (v: number | null, part: number, whole: number) =>
  v == null ? null : (v * part) / whole

function row(
  e: TaxEvent,
  amount: number,
  lot: Lot | null,
  cost: number | null
): GainRow {
  const proceeds = share(e.value, amount, e.amount)
  return {
    wallet: e.wallet,
    signature: e.signature,
    time: e.time,
    mint: e.mint,
    symbol: e.symbol,
    amount,
    proceeds,
    lot: lot?.signature ? { signature: lot.signature, time: lot.time } : null,
    cost: lot?.signature ? cost : null,
    gain:
      proceeds == null || !lot?.signature || cost == null
        ? null
        : proceeds - cost,
    term: lot?.signature
      ? isLongTerm(lot.time, e.time)
        ? "long"
        : "short"
      : "unknown",
  }
}

// Takes `amount` from the front of a queue: the lots used (split pro rata), then an unknown lot for any shortfall.
function take(q: Lot[], amount: number): Lot[] {
  const out: Lot[] = []
  let left = amount
  while (left > amount * EPS && q.length) {
    const lot = q[0],
      n = Math.min(left, lot.amount)
    out.push({ ...lot, amount: n, value: share(lot.value, n, lot.amount) })
    lot.value = share(lot.value, lot.amount - n, lot.amount)
    lot.amount -= n
    left -= n
    if (lot.amount <= n * EPS) q.shift()
  }
  if (left > amount * EPS)
    out.push({ amount: left, value: null, time: 0, signature: null })
  return out
}

// Pure: first in, first out within each wallet (IRS FAQ Q41, without specific identification; basis is tracked
// per wallet). A move between the user's wallets carries the oldest lots across, keeping their cost and date.
export function fifo(events: TaxEvent[]): GainRow[] {
  const lots = new Map<string, Lot[]>()
  const queue = (wallet: string, mint: string) =>
    lots.get(wallet + " " + mint) ??
    lots.set(wallet + " " + mint, []).get(wallet + " " + mint)!
  const out: GainRow[] = []
  for (const e of events) {
    const q = queue(e.wallet, e.mint)
    if (e.kind === "acquire")
      q.push({
        amount: e.amount,
        value: e.value,
        time: e.time,
        signature: e.signature,
      })
    else if (e.kind === "dispose")
      for (const lot of take(q, e.amount))
        out.push(row(e, lot.amount, lot, lot.value))
    else {
      const to = queue(e.to!, e.mint)
      to.push(...take(q, e.amount))
      to.sort(
        (x, y) =>
          (x.signature ? x.time : -Infinity) -
          (y.signature ? y.time : -Infinity)
      ) // oldest first; unknown lots predate the year
    }
  }
  return out
}

// Pure: average cost of the units acquired in the year (the cross-check against CoinGecko's average buy).
// Not a US method for crypto: the US profile uses fifo. Holding period isn't defined for a pool: "unknown".
export function averageCost(events: TaxEvent[]): GainRow[] {
  const pool = new Map<string, { amount: number; value: number | null }>()
  const out: GainRow[] = []
  for (const e of events) {
    if (e.kind === "move") continue // one pool across the user's wallets: a move changes nothing
    const p =
      pool.get(e.mint) ?? pool.set(e.mint, { amount: 0, value: 0 }).get(e.mint)!
    if (e.kind === "acquire") {
      p.value = p.value == null || e.value == null ? null : p.value + e.value
      p.amount += e.amount
      continue
    }
    const n = Math.min(e.amount, p.amount)
    if (n > e.amount * EPS) {
      const cost = share(p.value, n, p.amount)
      const r = row(
        e,
        n,
        { amount: n, value: cost, time: e.time, signature: "pool" },
        cost
      )
      out.push({ ...r, lot: null, term: "unknown" })
      p.value = share(p.value, p.amount - n, p.amount)
      p.amount -= n
    }
    if (e.amount - n > e.amount * EPS)
      out.push(row(e, e.amount - n, null, null))
  }
  return out
}

// Country profiles as data. Each one is checked against official guidance; its sources travel with every export.
export const PROFILES = {
  us: {
    id: "us",
    country: "United States",
    currency: "usd", // basis is "the fair market value … in U.S. dollars" (FAQ Q21)
    method: "FIFO",
    match: fifo,
    longTerm:
      "held more than one year, counting from the day after acquisition",
    losses:
      "Losses offset gains. A net loss reduces other income by up to $3,000 a year ($1,500 if married filing separately); the rest carries forward.",
    fees: "Network fees are not included.",
    sources: [
      "IRS virtual currency FAQ Q6, Q16, Q21, Q41: irs.gov/individuals/international-taxpayers/frequently-asked-questions-on-virtual-currency-transactions",
      "IRS Topic 409: irs.gov/taxtopics/tc409",
    ],
    checked: "2026-12-15",
  },
} as const
export type Profile = (typeof PROFILES)[keyof typeof PROFILES]

export type Totals = {
  short: number
  long: number
  net: number
  gains: number
  losses: number
  unknown: number
}
// Pure: totals over the rows with a known gain; `unknown` counts rows that need the user (no cost or no price).
export function totals(rows: GainRow[]): Totals {
  const t: Totals = {
    short: 0,
    long: 0,
    net: 0,
    gains: 0,
    losses: 0,
    unknown: 0,
  }
  for (const r of rows) {
    if (r.gain == null) {
      t.unknown++
      continue
    }
    if (r.term === "long") t.long += r.gain
    else t.short += r.gain
    t.net += r.gain
    if (r.gain >= 0) t.gains += r.gain
    else t.losses += r.gain
  }
  return t
}

// Pure: a harvest made (or added) in this session as a swap, so the report includes it before the history is reloaded.
export function recordSwap(r: HarvestRecord): HistorySwap {
  return {
    signature: r.signature,
    time: Date.parse(r.date_utc) / 1000,
    sold: {
      mint: r.sold_mint,
      symbol: r.sold_symbol,
      amount: r.sold_amount,
      priceUsd: r.sold_price_usd_coingecko,
    },
    received: {
      mint: r.received_mint,
      symbol: r.received_symbol,
      amount: r.received_amount,
      priceUsd: r.received_price_usd_coingecko,
    },
    source: "rpc",
    anomalous: false,
    fx:
      r.fx_rate_usd_to_currency == null
        ? null
        : {
            rate: r.fx_rate_usd_to_currency,
            timeUtc: Date.parse(r.fx_rate_time_utc ?? r.date_utc) / 1000,
          },
  }
}

const iso = (t: number) => new Date(t * 1000).toISOString()
const us = (t: number) => {
  const d = iso(t)
  return `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`
}
const cents = (v: number | null) =>
  v == null ? null : Math.round(v * 100) / 100
const name = (r: GainRow) => r.symbol ?? r.mint

// Pure: the detailed export, one row per disposal and lot, with links to both transactions.
export function gainCsvRows(rows: GainRow[], profile: Profile) {
  return rows.map((r) => ({
    wallet: r.wallet,
    date_sold_utc: iso(r.time),
    token: r.symbol,
    mint: r.mint,
    amount: r.amount,
    date_acquired_utc: r.lot ? iso(r.lot.time) : null,
    proceeds: r.proceeds,
    cost: r.cost,
    gain: r.gain,
    term: r.term,
    currency: profile.currency,
    method: `${profile.method} (${profile.country})`,
    sold_tx: `https://solscan.io/tx/${r.signature}`,
    acquired_tx: r.lot ? `https://solscan.io/tx/${r.lot.signature}` : null,
    notes: [
      !r.lot && "Cost unknown: bought before the year or received by transfer",
      r.proceeds == null && "No price for this swap",
    ]
      .filter(Boolean)
      .join("; "),
  }))
}

// Pure: the columns of IRS Form 8949 (a)–(e) and (h), with its part: I short-term, II long-term.
// Rows without a known cost or term are listed as "Unknown" for the user to complete, never filled in.
export function form8949Rows(rows: GainRow[]) {
  return rows.map((r) => ({
    part:
      r.term === "short"
        ? "I (short-term)"
        : r.term === "long"
          ? "II (long-term)"
          : "Unknown",
    "(a) Description of property": `${+r.amount.toPrecision(12)} ${name(r)}`,
    "(b) Date acquired": r.lot ? us(r.lot.time) : null,
    "(c) Date sold or disposed of": us(r.time),
    "(d) Proceeds": cents(r.proceeds),
    "(e) Cost or other basis": cents(r.cost),
    "(h) Gain or (loss)": cents(r.gain),
  }))
}

import type { HistorySwap } from "./api.ts"

// A swap is two events: a disposal of what was sold and an acquisition of what was received, both at one
// value: what was received (its market value at the swap), else what was sold, in the report's currency at
// the swap's exchange rate. null = no price for either side, or no rate: never guessed.
export type TaxEvent = {
  kind: "acquire" | "dispose"
  mint: string
  symbol: string | null
  amount: number
  value: number | null
  time: number // UTC seconds
  signature: string
}

export function swapValueUsd(s: HistorySwap): number | null {
  if (s.received.priceUsd != null) return s.received.amount * s.received.priceUsd
  if (s.sold.priceUsd != null) return s.sold.amount * s.sold.priceUsd
  return null
}

// Pure: the events of a list of swaps (any order), oldest first; a disposal before the acquisition of the same swap.
export function taxEvents(swaps: HistorySwap[]): TaxEvent[] {
  const out: TaxEvent[] = []
  for (const s of [...swaps].sort((a, b) => a.time - b.time)) {
    const usd = swapValueUsd(s)
    const value = usd == null || !s.fx ? null : usd * s.fx.rate
    const ev = (kind: TaxEvent["kind"], l: HistorySwap["sold"]): TaxEvent => ({ kind, mint: l.mint, symbol: l.symbol, amount: l.amount, value, time: s.time, signature: s.signature })
    out.push(ev("dispose", s.sold), ev("acquire", s.received))
  }
  return out
}

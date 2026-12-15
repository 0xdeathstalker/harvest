// Typed client for the Harvest server. The CoinGecko key stays on the server; the browser only calls /api.

export type Loser = {
  network: string // CoinGecko onchain network id: solana, eth, base, …
  mint: string
  symbol: string
  name: string
  coinId: string | null
  balance: number
  balanceRaw: string
  priceUsd: number
  valueUsd: number
  lossUsd: number // balance × (price − average buy)
  avgBuyUsd: number
  basisPartial: boolean // part of the balance came by transfer; average buy may not reflect its cost
}

export type LosersResponse = {
  wallet: string
  realizedPnlUsd: number // bought-and-sold amounts only, stablecoins excluded
  realizedPartial: number // tokens with sales beyond what was bought; those sales are left out
  harvestableLossUsd: number
  losers: Loser[]
}

export type Twin = {
  coinId: string
  mint: string
  correlation: number
  days: number
  pool: string
  poolTraders24h: number
}

export type TwinsResponse = {
  categories: string[]
  twins: Twin[]
  note: string | null
}

export type Safety = {
  mintAuthority: string
  freezeAuthority: string
  honeypot: string
  gtScore: number | null
}

export type Verdict = "ok" | "warn" | "block"

export type Quote = {
  quote: unknown // raw Jupiter quote, sent back unchanged to /api/swap-tx
  in: {
    mint: string
    symbol: string
    amount: number
    valueUsd: number
    priceUsd: number
  }
  out: {
    mint: string
    symbol: string
    amount: number
    valueUsd: number
    priceUsd: number
    safety: Safety
  }
  minOutAmount: number
  priceImpactPct: number
  route: string[]
  slippageBps: number
  check: { verdict: Verdict; reasons: string[] }
}

export type TxStatus = {
  status: "pending" | "processed" | "confirmed" | "finalized"
  failed: boolean
  error: unknown
}

export type HarvestRecord = {
  date_utc: string
  signature: string
  wallet: string
  sold_symbol: string
  sold_mint: string
  sold_amount: number
  received_symbol: string
  received_mint: string
  received_amount: number
  sold_price_usd_coingecko: number | null
  proceeds_usd: number | null
  avg_buy_price_usd_coingecko: number | null
  cost_basis_usd: number | null
  realised_pnl_usd: number | null
  received_price_usd_coingecko: number | null
  received_value_usd: number | null
  currency: string
  fx_rate_usd_to_currency: number | null
  fx_rate_time_utc: string | null
  proceeds_in_currency: number | null
  cost_basis_in_currency: number | null
  realised_pnl_in_currency: number | null
  network_fee_sol: number
  notes: string
}

export type HistoryLeg = {
  mint: string
  symbol: string | null
  amount: number
  priceUsd: number | null
}
export type HistorySwap = {
  signature: string
  time: number
  sold: HistoryLeg
  received: HistoryLeg
  source: "coingecko" | "rpc"
  anomalous: boolean
  fx: { rate: number; timeUtc: number } | null
  network?: string // EVM swaps (plan 016); absent = solana
}
export type HistoryResponse = {
  swaps: HistorySwap[]
  skipped: string[]
  next: string | null
  reachedUtc: number
  note: string | null
  currency: string
}

export type LpMove = {
  signature: string
  time: number
  kind: "add" | "remove"
  dex: string
  share: { mint: string; amount: number }
  tokens: (HistoryLeg & { symbol: string | null })[]
}

export type Move = {
  signature: string
  time: number
  mint: string
  amount: number
  from: string
  to: string
}

export type Currency = {
  code: string
  name: string
  unit: string
  perUsd: number
}
export type FxResponse = { currencies: Currency[]; source: string }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  // Sent by Vercel's firewall, not our server, so the body isn't ours to read.
  if (res.status === 429)
    throw new ApiError(429, "Too many requests. Try again in a minute.")
  const body = await res.json().catch(() => ({
    error:
      res.status === 502
        ? "Harvest API server is not reachable"
        : `Server returned ${res.status}`,
  }))
  if (!res.ok)
    throw new ApiError(
      res.status,
      body.error ?? `Request failed (${res.status})`
    )
  return body as T
}

const qs = (params: Record<string, string>) =>
  new URLSearchParams(params).toString()

export const api = {
  losers: (wallet: string) =>
    call<LosersResponse>(`/api/losers?${qs({ wallet })}`),
  twins: (mint: string, coinId: string | null, network = "solana") =>
    call<TwinsResponse>(
      `/api/twins?${qs({ mint, coinId: coinId ?? "", network })}`
    ),
  quote: (
    inputMint: string,
    outputMint: string,
    balanceRaw: string,
    percent: number
  ) =>
    call<Quote>(
      `/api/quote?${qs({ inputMint, outputMint, balanceRaw, percent: String(percent) })}`
    ),
  swapTx: (quote: unknown, userPublicKey: string) =>
    call<{ swapTransaction: string }>("/api/swap-tx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quote, userPublicKey }),
    }),
  txStatus: (signature: string) =>
    call<TxStatus>(`/api/tx-status?${qs({ signature })}`),
  fill: (
    signature: string,
    wallet: string,
    currency: string,
    mints?: { inMint: string; outMint: string }
  ) =>
    call<{ record: HarvestRecord }>(
      `/api/fill?${qs({ signature, wallet, currency, ...(mints ?? {}) })}`
    ),
  fx: () => call<FxResponse>("/api/fx"),
  lpMoves: (wallet: string, year: number, before: string | null) =>
    call<{ moves: LpMove[]; next: string | null }>(
      `/api/lp-moves?${qs({ wallet, year: String(year), before: before ?? "" })}`
    ),
  transfers: (wallets: string[], year: number) =>
    call<{ moves: Move[]; note: string | null }>(
      `/api/transfers?${qs({ wallets: wallets.join(","), year: String(year) })}`
    ),
  history: (
    wallet: string,
    year: number,
    currency: string,
    cursor: string | null
  ) =>
    call<HistoryResponse>(
      `/api/history?${qs({ wallet, year: String(year), currency, ...(cursor ? { cursor } : {}) })}`
    ),
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Poll until confirmed or failed; "pending" after ~90s means the caller should tell the user to check Solscan.
export async function waitForConfirmation(
  signature: string,
  onStatus?: (s: TxStatus) => void
): Promise<TxStatus> {
  for (let i = 0; i < 45; i++) {
    // The swap is already sent, so a failed status check only means "don't know yet": keep polling.
    const s = await api.txStatus(signature).catch(() => null)
    if (s) onStatus?.(s)
    if (s && (s.failed || s.status === "confirmed" || s.status === "finalized"))
      return s
    await sleep(2000)
  }
  return { status: "pending", failed: false, error: null }
}

// The RPC may not have a just-confirmed tx for a few seconds (409): retry for up to 60s.
export async function fetchRecord(
  signature: string,
  wallet: string,
  currency: string,
  mints?: { inMint: string; outMint: string }
) {
  for (let i = 0; i < 12; i++) {
    try {
      return (await api.fill(signature, wallet, currency, mints)).record
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e
      await sleep(5000)
    }
  }
  throw new Error("Transaction not found after 60s. Add it later by signature.")
}

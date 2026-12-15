// Every swap in a wallet's history, priced at its own time (plan 014).
// Two sources give the same shape: CoinGecko's wallet trades for recent swaps, the Solana RPC for older ones.

import { detectSwapMints, fillFromTx } from "./record.ts";
import { cgGet } from "./coingecko.ts";

export type Leg = { mint: string; amount: number; priceUsd: number | null };
export type Swap = {
  signature: string;
  time: number; // UTC seconds
  sold: Leg;
  received: Leg;
  source: "coingecko" | "rpc"; // coingecko: its trade-time price; rpc: 1-minute candle before the swap
  anomalous: boolean; // CoinGecko flagged the trade's price as anomalous
};

// One row of GET /onchain/networks/solana/wallets/{address}/trades (data[].attributes).
export type TradeRow = {
  tx_hash: string;
  block_timestamp: string;
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd: string | null;
  price_to_in_usd: string | null;
  is_anomalous?: boolean;
};

const num = (s: string | null | undefined) => (s == null || s === "" || !Number.isFinite(Number(s)) ? null : Number(s));

// Pure: CoinGecko lists one row per hop, so a routed swap (WIF -> SOL -> PENGU) is several rows with
// the same tx_hash. Net each token over the transaction: what left the wallet is sold, what arrived is
// received; a token routed through cancels out. Transactions that don't net to one out and one in are
// returned in `skipped` rather than guessed.
export function joinTradeRows(rows: TradeRow[]): { swaps: Swap[]; skipped: string[] } {
  const byTx = new Map<string, TradeRow[]>();
  for (const r of rows) byTx.set(r.tx_hash, [...(byTx.get(r.tx_hash) ?? []), r]);

  const swaps: Swap[] = [];
  const skipped: string[] = [];
  for (const [signature, group] of byTx) {
    const net = new Map<string, { amount: number; priceUsd: number | null }>();
    const add = (mint: string, amount: number, price: number | null) => {
      const n = net.get(mint) ?? { amount: 0, priceUsd: null };
      net.set(mint, { amount: n.amount + amount, priceUsd: n.priceUsd ?? price });
    };
    for (const r of group) {
      add(r.from_token_address, -Number(r.from_token_amount), num(r.price_from_in_usd));
      add(r.to_token_address, Number(r.to_token_amount), num(r.price_to_in_usd));
    }
    // Rank by USD value so a routing token's rounding dust never wins.
    const legs = [...net].map(([mint, n]) => ({ mint, ...n, usd: n.amount * (n.priceUsd ?? 0) }));
    const sold = legs.filter((l) => l.amount < 0).sort((a, b) => a.usd - b.usd)[0];
    const received = legs.filter((l) => l.amount > 0).sort((a, b) => b.usd - a.usd)[0];
    if (!sold || !received) {
      skipped.push(signature);
      continue;
    }
    swaps.push({
      signature,
      time: Date.parse(group[0].block_timestamp) / 1000,
      sold: { mint: sold.mint, amount: -sold.amount, priceUsd: sold.priceUsd },
      received: { mint: received.mint, amount: received.amount, priceUsd: received.priceUsd },
      source: "coingecko",
      anomalous: group.some((r) => r.is_anomalous),
    });
  }
  return { swaps: swaps.sort((a, b) => b.time - a.time), skipped };
}

// Pure: a parsed RPC transaction as a swap, unpriced, using the same balance reading as harvest records
// (`fillFromTx`). Null when the wallet didn't swap one token for another (transfers, failed transactions).
export function swapFromTx(tx: any, wallet: string, signature: string): Swap | null {
  if (!tx || tx.meta?.err) return null;
  const mints = detectSwapMints(tx, wallet);
  if (!mints) return null;
  try {
    const f = fillFromTx(tx, wallet, mints.inMint, mints.outMint);
    return {
      signature,
      time: f.blockTime,
      sold: { mint: mints.inMint, amount: f.inAmount, priceUsd: null },
      received: { mint: mints.outMint, amount: f.outAmount, priceUsd: null },
      source: "rpc",
      anomalous: false,
    };
  } catch {
    return null; // fillFromTx refuses fills it can't read exactly
  }
}

// ---- Paged history (one request does a bounded amount of work; the client follows `next`) ----

const DAY = 86_400;
const WINDOW = 30 * DAY - 60; // CoinGecko allows at most 30 days between `from` and `to`
// CoinGecko's wallet trades began at about this time for every wallet checked on 15 Dec 2026
// (27.5 days earlier). Whether that's a fixed start or a rolling window isn't known yet, so the
// boundary is the later of the two: swaps before it come from the RPC.
export const CG_TRADES_SINCE = Date.UTC(2026, 10, 17, 20) / 1000;
export const coingeckoFrom = (now: number) => Math.max(CG_TRADES_SINCE, Math.floor(now - 27 * DAY));
export const CG_PAGES_PER_CALL = 8; // 300 trades each; keeps a request well under Vercel's 60 s
export const MAX_CG_PAGES = 60; // per history: about 18,000 trades. Busier wallets are bots; say so.

export type Cursor =
  | { stage: "cg"; to: number; page?: string; carry?: TradeRow[]; pages: number }
  | { stage: "rpc"; before?: string; scanned: number };

export type HistoryPage = {
  swaps: Swap[];
  skipped: string[]; // transactions that aren't one-token-for-another swaps
  next: Cursor | null;
  reachedUtc: number; // history is complete from here to the end of the year
  note?: string; // why the history stopped early, if it did
};

export const yearRange = (year: number, now: number) => ({
  start: Date.UTC(year, 0, 1) / 1000,
  end: Math.min(Date.UTC(year + 1, 0, 1) / 1000 - 1, Math.floor(now)),
});

const KEEP: (keyof TradeRow)[] = ["tx_hash", "block_timestamp", "from_token_address", "to_token_address", "from_token_amount", "to_token_amount", "price_from_in_usd", "price_to_in_usd", "is_anomalous"];
const slim = (a: any): TradeRow => Object.fromEntries(KEEP.map((k) => [k, a[k]])) as TradeRow;

// Recent swaps from CoinGecko, newest first, 30-day windows from the end of the year back to the
// boundary. A transaction's rows can straddle two pages, so the last one is carried to the next call.
export async function coingeckoPage(wallet: string, year: number, c: Extract<Cursor, { stage: "cg" }>, now: number, budget = CG_PAGES_PER_CALL): Promise<HistoryPage> {
  const { start: yearStart } = yearRange(year, now);
  const start = Math.max(yearStart, coingeckoFrom(now));
  const rows: TradeRow[] = [...(c.carry ?? [])];
  let cur: Cursor | null = { ...c, carry: undefined };
  for (let i = 0; i < budget && cur?.stage === "cg"; i++) {
    if (cur.to < start) { cur = { stage: "rpc", scanned: 0 }; break; }
    if (cur.pages >= MAX_CG_PAGES) {
      const { swaps, skipped } = joinTradeRows(rows);
      return { swaps, skipped, next: null, reachedUtc: cur.to, note: `Stopped after ${MAX_CG_PAGES * 300} trades: this wallet trades like a bot. Swaps before ${new Date(cur.to * 1000).toISOString().slice(0, 16)} UTC aren't included.` };
    }
    const from = Math.max(start, cur.to - WINDOW);
    const recent = now - cur.to < 2 * 3600;
    const json = await cgGet(
      `/onchain/networks/solana/wallets/${wallet}/trades?from=${from}&to=${cur.to}&per_page=300&include_anomalous=true${cur.page ? `&cursor=${encodeURIComponent(cur.page)}` : ""}`,
      recent ? 60 : DAY,
    );
    rows.push(...(json.data ?? []).map((d: any) => slim(d.attributes)));
    const nextPage: string | null = json.meta?.next_cursor ?? null;
    cur = nextPage
      ? { stage: "cg", to: cur.to, page: nextPage, pages: cur.pages + 1 }
      : from <= start
        ? { stage: "rpc", scanned: 0 }
        : { stage: "cg", to: from - 1, pages: cur.pages + 1 };
  }
  // Hold back the last transaction while more pages of the same window follow.
  let carry: TradeRow[] = [];
  if (cur?.stage === "cg" && cur.page && rows.length) {
    const last = rows[rows.length - 1].tx_hash;
    carry = rows.filter((r) => r.tx_hash === last);
    rows.splice(rows.length - carry.length);
  }
  const { swaps, skipped } = joinTradeRows(rows);
  const reachedUtc = cur?.stage === "cg" ? (cur.page ? Math.min(...swaps.map((s) => s.time), cur.to) : cur.to + 1) : start;
  if (cur?.stage === "cg" && carry.length) cur = { ...cur, carry };
  return { swaps, skipped, next: cur, reachedUtc };
}

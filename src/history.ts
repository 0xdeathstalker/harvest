// Every swap in a wallet's history, priced at its own time (plan 014).
// Two sources give the same shape: CoinGecko's wallet trades for recent swaps, the Solana RPC for older ones.

import { detectSwapMints, fillFromTx } from "./record.ts";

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

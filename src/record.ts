export const WSOL = "So11111111111111111111111111111111111111112";
const MAX_PRICE_AGE_SEC = 3600;
const MAX_TIP_SOL = 0.01; // largest SOL payment beside a token-for-token swap still read as a tip

// Pure: net balance change per mint for `wallet` in one parsed transaction (UI units).
// Native SOL is merged into WSOL; the network fee and token-account deposits are excluded,
// so only the trade itself remains. Ported from TrueFill, where it was tested on live swaps.
export function balanceDeltas(tx: any, wallet: string): Map<string, number> {
  const deltas = new Map<string, number>();
  const add = (mint: string, v: number) => deltas.set(mint, (deltas.get(mint) ?? 0) + v);
  const meta = tx.meta;
  const keys: string[] = tx.transaction.message.accountKeys.map((k: any) => (typeof k === "string" ? k : k.pubkey));
  const i = keys.indexOf(wallet);
  if (i >= 0) {
    let lamports = meta.postBalances[i] - meta.preBalances[i];
    if (i === 0) lamports += meta.fee; // fee payer: fee is reported separately
    // Deposit locked in a token account: its SOL balance, minus the wrapped SOL it holds. Solana has changed the amount, so never assume it.
    const deposit = (b: any, balances: number[]) => balances[b.accountIndex] - (b.mint === WSOL ? Math.round(Number(b.uiTokenAmount.uiAmountString) * 1e9) : 0);
    const own = (list: any[]) => list.filter((b) => b.owner === wallet);
    const has = (list: any[], b: any) => list.some((x) => x.accountIndex === b.accountIndex);
    for (const b of own(meta.postTokenBalances)) if (!has(meta.preTokenBalances, b)) lamports += deposit(b, meta.postBalances); // opened: refundable, not spent
    for (const b of own(meta.preTokenBalances)) if (!has(meta.postTokenBalances, b)) lamports -= deposit(b, meta.preBalances); // closed: refund, not earned
    if (lamports !== 0) add(WSOL, lamports / 1e9);
  }
  for (const b of meta.preTokenBalances) if (b.owner === wallet) add(b.mint, -Number(b.uiTokenAmount.uiAmountString));
  for (const b of meta.postTokenBalances) if (b.owner === wallet) add(b.mint, Number(b.uiTokenAmount.uiAmountString));
  return deltas;
}

export type Fill = { blockTime: number; inAmount: number; outAmount: number; feeSol: number };

// SPL amounts have at most 9 decimals; summing UI floats leaves noise like 1550.6319640000002.
const tokenRound = (x: number) => Number(x.toFixed(9));

// Pure: the single token the wallet gave up and the single token it received, or null if not a 1-in-1-out swap.
export function detectSwapMints(tx: any, wallet: string): { inMint: string; outMint: string } | null {
  if (tx.meta?.err) return null;
  const moved = [...balanceDeltas(tx, wallet)].filter(([m, d]) => Math.abs(d) > (m === WSOL ? 1e-6 : 0));
  // One token out and one token in, with a little SOL paid beside them: that's the swap, and the SOL is a
  // tip (bots and fast routes tip a few thousand lamports on top of the network fee). SOL received, or
  // more than MAX_TIP_SOL paid, is a real leg: then token dust beside it makes the swap ambiguous (below).
  // ponytail: fixed tip ceiling; a tip above it reads as "not a swap", never as a wrong swap.
  const tokens = moved.filter(([m]) => m !== WSOL);
  const tOut = tokens.filter(([, d]) => d < 0), tIn = tokens.filter(([, d]) => d > 0);
  const sol = moved.find(([m]) => m === WSOL)?.[1] ?? 0;
  if (tOut.length === 1 && tIn.length === 1 && sol <= 0 && sol >= -MAX_TIP_SOL) return { inMint: tOut[0][0], outMint: tIn[0][0] };
  const out = moved.filter(([, d]) => d < 0);
  const inn = moved.filter(([, d]) => d > 0);
  return out.length === 1 && inn.length === 1 ? { inMint: out[0][0], outMint: inn[0][0] } : null;
}

// Pure: what the wallet actually gave up (inMint) and received (outMint) in a confirmed swap.
export function fillFromTx(tx: any, wallet: string, inMint: string, outMint: string): Fill {
  if (tx.meta?.err) throw new Error("Transaction failed onchain");
  const d = balanceDeltas(tx, wallet);
  const inAmount = tokenRound(-(d.get(inMint) ?? 0));
  const outAmount = tokenRound(d.get(outMint) ?? 0);
  if (!(inAmount > 0) || !(outAmount > 0)) throw new Error("Transaction is not a swap of these tokens for this wallet");
  return { blockTime: tx.blockTime, inAmount, outAmount, feeSol: tx.meta.fee / 1e9 };
}

// Pure: market price just before `ts` from 1-minute candles [t, o, h, l, c, v] (any order).
// Uses the close of the last candle that started before the swap's own minute, so the swap
// doesn't set its own benchmark. Null when that candle is over an hour old: never guess.
export function priceAt(candles: number[][], ts: number): number | null {
  const minuteStart = ts - (ts % 60);
  const before = candles.filter((c) => c[0] < minuteStart).sort((a, b) => b[0] - a[0])[0];
  if (!before || ts - before[0] > MAX_PRICE_AGE_SEC) return null;
  return before[4];
}

export type HarvestRecord = {
  date_utc: string;
  signature: string;
  wallet: string;
  sold_symbol: string;
  sold_mint: string;
  sold_amount: number;
  received_symbol: string;
  received_mint: string;
  received_amount: number;
  sold_price_usd_coingecko: number | null;
  proceeds_usd: number | null;
  avg_buy_price_usd_coingecko: number | null;
  cost_basis_usd: number | null;
  realised_pnl_usd: number | null;
  received_price_usd_coingecko: number | null;
  received_value_usd: number | null;
  currency: string;
  fx_rate_usd_to_currency: number | null;
  fx_rate_time_utc: string | null;
  proceeds_in_currency: number | null;
  cost_basis_in_currency: number | null;
  realised_pnl_in_currency: number | null;
  network_fee_sol: number;
  notes: string;
};

type Side = { mint: string; symbol: string; priceUsd: number | null };
// USD to the user's currency at the swap's time (src/fx.ts). Null rate = none found near the swap.
export type RecordFx = { currency: string; rate: number | null; timeUtc: number | null };
const NO_FX: RecordFx = { currency: "usd", rate: 1, timeUtc: null };

// Pure: the tax record for one harvest. Missing inputs leave dependent fields null, with a note.
export function buildRecord(
  signature: string, wallet: string, fill: Fill, sold: Side, received: Side, avgBuyUsd: number | null, fx: RecordFx = NO_FX,
): HarvestRecord {
  const notes: string[] = [];
  if (sold.priceUsd == null) notes.push(`No CoinGecko price for ${sold.symbol} within 1h before the swap`);
  if (received.priceUsd == null) notes.push(`No CoinGecko price for ${received.symbol} within 1h before the swap`);
  if (avgBuyUsd == null) notes.push(`No average buy price for ${sold.symbol} in CoinGecko PnL`);
  if (fx.rate == null) notes.push(`No exchange rate to ${fx.currency.toUpperCase()} near the swap`);
  notes.push("Cost basis = CoinGecko PnL average buy price");

  const proceeds = sold.priceUsd == null ? null : fill.inAmount * sold.priceUsd;
  const costBasis = avgBuyUsd == null ? null : fill.inAmount * avgBuyUsd;
  const realised = proceeds == null || costBasis == null ? null : proceeds - costBasis;
  const local = (usd: number | null) => (usd == null || fx.rate == null ? null : usd * fx.rate);
  return {
    date_utc: new Date(fill.blockTime * 1000).toISOString(),
    signature,
    wallet,
    sold_symbol: sold.symbol,
    sold_mint: sold.mint,
    sold_amount: fill.inAmount,
    received_symbol: received.symbol,
    received_mint: received.mint,
    received_amount: fill.outAmount,
    sold_price_usd_coingecko: sold.priceUsd,
    proceeds_usd: proceeds,
    avg_buy_price_usd_coingecko: avgBuyUsd,
    cost_basis_usd: costBasis,
    realised_pnl_usd: realised,
    received_price_usd_coingecko: received.priceUsd,
    received_value_usd: received.priceUsd == null ? null : fill.outAmount * received.priceUsd,
    currency: fx.currency,
    fx_rate_usd_to_currency: fx.rate,
    fx_rate_time_utc: fx.timeUtc == null ? null : new Date(fx.timeUtc * 1000).toISOString(),
    proceeds_in_currency: local(proceeds),
    cost_basis_in_currency: local(costBasis),
    realised_pnl_in_currency: local(realised),
    network_fee_sol: fill.feeSol,
    notes: notes.join("; "),
  };
}

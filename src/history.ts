// Every swap in a wallet's history, priced at its own time (plan 014).
// Two sources give the same shape: CoinGecko's wallet trades for recent swaps, the Solana RPC for older ones.

import { balanceDeltas, detectSwapMints, fillFromTx, priceAt } from "./record.ts";
import { cgGet, EVM_ADDRESS, EVM_NETWORKS, isEvm, minuteCandlesBefore } from "./coingecko.ts";
import { rpc, rpcBatch } from "./solana.ts";
import { lpMoveFromTx, type LpMove } from "./lp.ts";

export type Leg = { mint: string; amount: number; priceUsd: number | null };
export type Swap = {
  signature: string;
  time: number; // UTC seconds
  sold: Leg;
  received: Leg;
  source: "coingecko" | "rpc"; // coingecko: its trade-time price; rpc: 1-minute candle before the swap
  anomalous: boolean; // CoinGecko flagged the trade's price as anomalous
  network?: string; // EVM swaps (plan 016); absent = solana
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
  | { stage: "cg"; to: number; page?: string; carry?: TradeRow[]; pages: number; net?: number } // net: index into EVM_NETWORKS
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

const KEEP_NET = (network: string) => (swaps: Swap[]) => (network === "solana" ? swaps : swaps.map((s) => ({ ...s, network })));
const KEEP: (keyof TradeRow)[] = ["tx_hash", "block_timestamp", "from_token_address", "to_token_address", "from_token_amount", "to_token_amount", "price_from_in_usd", "price_to_in_usd", "is_anomalous"];
const slim = (a: any): TradeRow => Object.fromEntries(KEEP.map((k) => [k, a[k]])) as TradeRow;

// Recent swaps from CoinGecko, newest first, 30-day windows from the end of the year back to the
// boundary. A transaction's rows can straddle two pages, so the last one is carried to the next call.
// EVM wallets (plan 016): CoinGecko has the whole year there (checked back to January 2026 on Base), so
// each network is walked from the end of the year to its start in turn, and there's no RPC stage.
export async function coingeckoPage(wallet: string, year: number, c: Extract<Cursor, { stage: "cg" }>, now: number, budget = CG_PAGES_PER_CALL): Promise<HistoryPage> {
  const { start: yearStart, end } = yearRange(year, now);
  const evm = isEvm(wallet);
  const network = evm ? EVM_NETWORKS[c.net ?? 0] : "solana";
  const start = evm ? yearStart : Math.max(yearStart, coingeckoFrom(now));
  // After this network: the next EVM network from the end of the year, or the RPC (Solana), or done.
  const tag = KEEP_NET(network);
  const after = (): Cursor | null => (!evm ? { stage: "rpc", scanned: 0 } : (c.net ?? 0) + 1 < EVM_NETWORKS.length ? { stage: "cg", to: end, pages: 0, net: (c.net ?? 0) + 1 } : null);
  const rows: TradeRow[] = [...(c.carry ?? [])];
  let cur: Cursor | null = { ...c, carry: undefined };
  for (let i = 0; i < budget && cur?.stage === "cg"; i++) {
    if (cur.to < start) { cur = after(); break; }
    if (cur.pages >= MAX_CG_PAGES) {
      const { swaps, skipped } = joinTradeRows(rows);
      if (evm && after()) return { swaps: tag(swaps), skipped, next: after(), reachedUtc: cur.to, note: `Stopped on ${network} after ${MAX_CG_PAGES * 300} trades: this wallet trades like a bot.` };
      return { swaps: tag(swaps), skipped, next: null, reachedUtc: cur.to, note: `Stopped after ${MAX_CG_PAGES * 300} trades: this wallet trades like a bot. Swaps before ${new Date(cur.to * 1000).toISOString().slice(0, 16)} UTC aren't included.` };
    }
    const from = Math.max(start, cur.to - WINDOW);
    const recent = now - cur.to < 2 * 3600;
    const json = await cgGet(
      `/onchain/networks/${network}/wallets/${wallet}/trades?from=${from}&to=${cur.to}&per_page=300&include_anomalous=true${cur.page ? `&cursor=${encodeURIComponent(cur.page)}` : ""}`,
      recent ? 60 : DAY,
    );
    rows.push(...(json.data ?? []).map((d: any) => slim(d.attributes)));
    const nextPage: string | null = json.meta?.next_cursor ?? null;
    const net = evm ? { net: c.net ?? 0 } : {};
    cur = nextPage
      ? { stage: "cg", to: cur.to, page: nextPage, pages: cur.pages + 1, ...net }
      : from <= start
        ? after()
        : { stage: "cg", to: from - 1, pages: cur.pages + 1, ...net };
    if (evm && cur?.stage === "cg" && (cur.net ?? 0) !== (c.net ?? 0)) break; // one network per call keeps the carry simple
  }
  // Hold back the last transaction while more pages of the same window follow.
  let carry: TradeRow[] = [];
  if (cur?.stage === "cg" && cur.page && rows.length) {
    const last = rows[rows.length - 1].tx_hash;
    carry = rows.filter((r) => r.tx_hash === last);
    rows.splice(rows.length - carry.length);
  }
  const { swaps, skipped } = joinTradeRows(rows);
  const sameNet = cur?.stage === "cg" && (cur.net ?? 0) === (c.net ?? 0);
  // ponytail: on EVM, progress restarts at the end of the year for each network.
  const reachedUtc = cur?.stage === "cg" && sameNet ? (cur.page ? Math.min(...swaps.map((s) => s.time), cur.to) : cur.to + 1) : start;
  if (cur?.stage === "cg" && carry.length) cur = { ...cur, carry };
  return { swaps: tag(swaps), skipped, next: cur, reachedUtc };
}

export const RPC_TX_PER_CALL = 40; // transactions read and priced per call: 60 took up to 29 s with a cold cache
export const MAX_RPC_SCANNED = 20_000; // signatures per history; past this the wallet is a bot

type Sig = { signature: string; blockTime: number | null; err: unknown };

// Pure: which of a page of signatures (newest first) the RPC stage should read. Newer than `cut` is
// CoinGecko's (or another year's); older than `start` ends the history; failed transactions moved
// nothing. Stops once `room` transactions are picked or `scanLeft` signatures are looked at.
export function pickSignatures(sigs: Sig[], cut: number, start: number, room: number, scanLeft: number) {
  const picked: string[] = [];
  let i = 0;
  for (; i < sigs.length && picked.length < room && i < scanLeft; i++) {
    const s = sigs[i];
    if (s.blockTime == null || s.blockTime >= cut || s.err) continue;
    if (s.blockTime < start) return { picked, scanned: i, last: sigs[i - 1]?.signature, reached: start, done: true };
    picked.push(s.signature);
  }
  return { picked, scanned: i, last: sigs[i - 1]?.signature, reached: sigs[i - 1]?.blockTime ?? cut, done: false };
}

const priceLeg = async (leg: Leg, time: number): Promise<Leg> => ({ ...leg, priceUsd: priceAt(await minuteCandlesBefore(leg.mint, time), time) });

// Older swaps from the Solana RPC: page back through the wallet's signatures, read each transaction
// like a harvest record, and price both sides from the 1-minute candle before it.
export async function rpcPage(wallet: string, year: number, c: Extract<Cursor, { stage: "rpc" }>, now: number): Promise<HistoryPage> {
  const { start, end } = yearRange(year, now);
  const cut = Math.min(coingeckoFrom(now), end + 1);
  if (cut <= start) return { swaps: [], skipped: [], next: null, reachedUtc: start }; // CoinGecko covered the whole year
  const picked: string[] = [];
  let before = c.before, scanned = c.scanned, reached = cut, done = false;
  while (picked.length < RPC_TX_PER_CALL && !done && scanned < MAX_RPC_SCANNED) {
    const sigs: Sig[] = await rpc("getSignaturesForAddress", [wallet, { limit: 1000, ...(before && { before }) }]);
    if (!sigs.length) { done = true; reached = start; break; }
    const p = pickSignatures(sigs, cut, start, RPC_TX_PER_CALL - picked.length, MAX_RPC_SCANNED - scanned);
    picked.push(...p.picked);
    scanned += p.scanned;
    before = p.last ?? before;
    reached = Math.min(reached, p.reached);
    done = p.done;
  }

  const swaps: Swap[] = [];
  const skipped: string[] = [];
  for (let i = 0; i < picked.length; i += 20) {
    const batch = picked.slice(i, i + 20);
    const txs = await rpcBatch(batch.map((s) => ({ method: "getTransaction", params: [s, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }] })));
    batch.forEach((s, j) => {
      const swap = swapFromTx(txs[j], wallet, s);
      if (swap) swaps.push(swap);
      else skipped.push(s);
    });
  }
  for (let i = 0; i < swaps.length; i += 8) {
    await Promise.all(swaps.slice(i, i + 8).map(async (s) => {
      [s.sold, s.received] = await Promise.all([priceLeg(s.sold, s.time), priceLeg(s.received, s.time)]);
    }));
  }

  if (done) return { swaps, skipped, next: null, reachedUtc: start };
  if (scanned >= MAX_RPC_SCANNED)
    return { swaps, skipped, next: null, reachedUtc: reached, note: `Stopped after reading ${MAX_RPC_SCANNED.toLocaleString("en-US")} transactions: this wallet trades like a bot. Swaps before ${new Date(reached * 1000).toISOString().slice(0, 16)} UTC aren't included.` };
  return { swaps, skipped, next: { stage: "rpc", before, scanned }, reachedUtc: reached };
}

// One step of a wallet's history for a tax year: CoinGecko first, then the RPC. Start with `cursor` null.
export function historyPage(wallet: string, year: number, cursor: Cursor | null, now = Date.now() / 1000): Promise<HistoryPage> {
  const c = cursor ?? { stage: "cg" as const, to: yearRange(year, now).end, pages: 0, ...(isEvm(wallet) && { net: 0 }) };
  return c.stage === "cg" ? coingeckoPage(wallet, year, c, now) : rpcPage(wallet, year, c, now);
}

// ---- Cursor in the URL: opaque to the client, checked before use ----

export const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString("base64url");

const SOL_SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
const SOL_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_TX = /^0x[0-9a-fA-F]{64}$/;
const SIG = { test: (s: string) => SOL_SIG.test(s) || EVM_TX.test(s) };
const MINT = { test: (s: string) => SOL_MINT.test(s) || EVM_ADDRESS.test(s) };
const isInt = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const isRow = (r: any) =>
  r && SIG.test(r.tx_hash) && !Number.isNaN(Date.parse(r.block_timestamp)) && MINT.test(r.from_token_address) && MINT.test(r.to_token_address) &&
  [r.from_token_amount, r.to_token_amount].every((x) => typeof x === "string" && Number.isFinite(Number(x))) &&
  [r.price_from_in_usd, r.price_to_in_usd].every((x) => x == null || (typeof x === "string" && x.length < 100));

// Pure: a cursor from `encodeCursor`, or null if it's malformed in any way.
export function decodeCursor(s: string): Cursor | null {
  let c: any;
  try {
    c = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (c?.stage === "cg" && isInt(c.to) && isInt(c.pages) && (c.page == null || (typeof c.page === "string" && c.page.length < 1000)) &&
    (c.carry == null || (Array.isArray(c.carry) && c.carry.length <= 50 && c.carry.every(isRow))))
    if (c.net == null || (Number.isSafeInteger(c.net) && c.net >= 0 && c.net < EVM_NETWORKS.length))
      return { stage: "cg", to: c.to, pages: c.pages, ...(c.page && { page: c.page }), ...(c.carry && { carry: c.carry.map(slim) }), ...(c.net != null && { net: c.net }) };
  if (c?.stage === "rpc" && isInt(c.scanned) && (c.before == null || SOL_SIG.test(c.before)))
    return { stage: "rpc", scanned: c.scanned, ...(c.before && { before: c.before }) };
  return null;
}

// ---- Transfers between the user's own wallets (plan 015 phase 4) ----
export type Move = { signature: string; time: number; mint: string; amount: number; from: string; to: string };

// Pure: what one transaction moved between the given wallets. A mint that left exactly one of them and
// reached exactly one other is a move of the amount received (the sender's change also includes the fee).
// Swaps and failed transactions move nothing.
export function movesFromTx(tx: any, wallets: string[], signature: string): Move[] {
  if (!tx || tx.meta?.err || tx.blockTime == null) return [];
  if (wallets.some((w) => detectSwapMints(tx, w))) return [];
  const deltas = wallets.map((w) => balanceDeltas(tx, w));
  const mints = new Set(deltas.flatMap((d) => [...d.keys()]));
  const out: Move[] = [];
  for (const mint of mints) {
    const from = wallets.filter((_, i) => (deltas[i].get(mint) ?? 0) < 0);
    const to = wallets.filter((_, i) => (deltas[i].get(mint) ?? 0) > 0);
    if (from.length === 1 && to.length === 1)
      out.push({ signature, time: tx.blockTime, mint, amount: deltas[wallets.indexOf(to[0])].get(mint)!, from: from[0], to: to[0] });
  }
  return out;
}

export const MAX_TRANSFER_SIGS = 10_000; // per wallet; busier wallets get a note
export const MAX_SHARED_TXS = 200;

// The year's moves between the wallets: only transactions that appear in two wallets' signature lists are read.
export async function transfersBetween(wallets: string[], year: number, now = Date.now() / 1000): Promise<{ moves: Move[]; note: string | null }> {
  const { start, end } = yearRange(year, now);
  const notes: string[] = [];
  const seen = new Map<string, number>(); // signature -> how many of the wallets it touches
  for (const w of wallets) {
    let before: string | undefined, n = 0;
    while (n < MAX_TRANSFER_SIGS) {
      const sigs: Sig[] = await rpc("getSignaturesForAddress", [w, { limit: 1000, ...(before && { before }) }]);
      if (!sigs.length) break;
      for (const s of sigs) if (!s.err && s.blockTime != null && s.blockTime >= start && s.blockTime <= end) seen.set(s.signature, (seen.get(s.signature) ?? 0) + 1);
      n += sigs.length;
      before = sigs.at(-1)!.signature;
      if ((sigs.at(-1)!.blockTime ?? 0) < start || sigs.length < 1000) break;
    }
    if (n >= MAX_TRANSFER_SIGS) notes.push(`${w.slice(0, 4)}… has over ${MAX_TRANSFER_SIGS.toLocaleString("en-US")} transactions; only the newest were checked.`);
  }
  let shared = [...seen].filter(([, k]) => k > 1).map(([s]) => s);
  if (shared.length > MAX_SHARED_TXS) {
    notes.push(`${shared.length} transactions touch two of these wallets; the newest ${MAX_SHARED_TXS} were read.`);
    shared = shared.slice(0, MAX_SHARED_TXS);
  }
  const moves: Move[] = [];
  for (let i = 0; i < shared.length; i += 20) {
    const batch = shared.slice(i, i + 20);
    const txs = await rpcBatch(batch.map((s) => ({ method: "getTransaction", params: [s, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }] })));
    batch.forEach((s, j) => moves.push(...movesFromTx(txs[j], wallets, s)));
  }
  return { moves: moves.sort((a, b) => a.time - b.time), note: notes.join(" ") || null };
}

// ---- Liquidity-pool moves (plan 017) ----
export type PricedLpMove = Omit<LpMove, "tokens"> & { signature: string; time: number; tokens: Leg[] };
export const LP_TXS_PER_CALL = 50; // 100 took up to 55 s to read and price; one call must stay under Vercel's 60 s

// One step of the year's adds and removes on the DEXes `lpMoveFromTx` knows, newest first, each token priced from
// the 1-minute candle before it. Every transaction is read (signatures don't say which program ran). Start with
// `before` undefined; follow `next` until null.
export async function lpMovesPage(wallet: string, year: number, before?: string, now = Date.now() / 1000): Promise<{ moves: PricedLpMove[]; next: string | null }> {
  const { start, end } = yearRange(year, now);
  const sigs: Sig[] = await rpc("getSignaturesForAddress", [wallet, { limit: LP_TXS_PER_CALL, ...(before && { before }) }]);
  const picked = sigs.filter((s) => !s.err && s.blockTime != null && s.blockTime >= start && s.blockTime <= end);
  const moves: PricedLpMove[] = [];
  for (let i = 0; i < picked.length; i += 20) {
    const batch = picked.slice(i, i + 20);
    const txs = await rpcBatch(batch.map((s) => ({ method: "getTransaction", params: [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }] })));
    batch.forEach((s, j) => {
      const m = lpMoveFromTx(txs[j], wallet);
      if (m) moves.push({ ...m, signature: s.signature, time: txs[j].blockTime, tokens: m.tokens.map((t) => ({ ...t, priceUsd: null as number | null })) });
    });
  }
  // A token CoinGecko doesn't know stays unpriced rather than failing the page.
  for (const m of moves) m.tokens = await Promise.all(m.tokens.map((t) => priceLeg(t, m.time).catch((): Leg => t)));
  const last = sigs.at(-1);
  const more = sigs.length === LP_TXS_PER_CALL && last?.blockTime != null && last.blockTime >= start;
  return { moves, next: more ? last.signature : null };
}

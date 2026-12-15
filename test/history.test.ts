import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coingeckoPage, decodeCursor, encodeCursor, joinTradeRows, pickSignatures, type TradeRow } from "../src/history.ts";
import { WSOL } from "../src/record.ts";

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const PENGU = "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv";
// CoinGecko wallet trades for 3W1o…rWde1 on 14 Dec 2026: the WIF buy (one row) and the harvest (two rows, via SOL).
const rows: TradeRow[] = JSON.parse(readFileSync(new URL("./fixtures/trades-3W1o.json", import.meta.url), "utf8"));

test("joinTradeRows: a routed swap becomes one swap; the routing token cancels out", () => {
  const { swaps, skipped } = joinTradeRows(rows);
  assert.deepEqual(skipped, []);
  assert.equal(swaps.length, 2);
  const [harvest, buy] = swaps; // newest first
  assert.equal(harvest.signature.slice(0, 8), "55H3oSAf");
  assert.deepEqual([harvest.sold.mint, harvest.sold.amount, harvest.received.mint, harvest.received.amount], [WIF, 0.327173, PENGU, 11.567132]);
  assert.equal(harvest.time, Date.parse("2026-12-14T20:28:38Z") / 1000);
  assert.ok(harvest.sold.priceUsd! > 0.1 && harvest.sold.priceUsd! < 0.11);
  assert.deepEqual([buy.sold.mint, buy.sold.amount, buy.received.mint, buy.received.amount], [WSOL, 0.0025, WIF, 1.308692]);
  assert.equal(buy.source, "coingecko");
});

test("joinTradeRows: a transaction that doesn't net to one token out and one in is skipped", () => {
  const row = { ...rows[0], tx_hash: "roundtrip", from_token_address: WSOL, to_token_address: WIF };
  const back = { ...row, from_token_address: WIF, to_token_address: WSOL, from_token_amount: row.to_token_amount, to_token_amount: row.from_token_amount };
  assert.deepEqual(joinTradeRows([row, back]), { swaps: [], skipped: ["roundtrip"] });
});

test("coingeckoPage: a transaction split across pages is carried, never recorded half", async () => {
  process.env.COINGECKO_API_KEY ||= "test";
  const wallet = "Test" + Math.random().toString(36).slice(2); // fresh cache paths every run
  const at = "2026-12-10T10:00:00Z";
  const row = (tx: string, from: string, to: string, a: string, b: string): TradeRow => ({ tx_hash: tx, block_timestamp: at, from_token_address: from, to_token_address: to, from_token_amount: a, to_token_amount: b, price_from_in_usd: "1", price_to_in_usd: "1" });
  const pages: Record<string, any> = {
    first: { data: [row("A", WIF, WSOL, "1", "2"), row("B", WIF, WSOL, "5", "10")].map((attributes) => ({ attributes })), meta: { next_cursor: "p2" } },
    p2: { data: [row("B", WSOL, PENGU, "10", "300"), row("C", PENGU, WSOL, "7", "1")].map((attributes) => ({ attributes })), meta: { next_cursor: null } },
  };
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => new Response(JSON.stringify(pages[new URL(url).searchParams.get("cursor") ?? "first"]))) as typeof fetch;
  try {
    const now = Date.parse("2026-12-15T00:00:00Z") / 1000;
    const one = await coingeckoPage(wallet, 2026, { stage: "cg", to: now, pages: 0 }, now, 1);
    assert.deepEqual(one.swaps.map((s) => s.signature), ["A"]); // B's second hop is on the next page
    assert.equal(one.next?.stage, "cg");
    const two = await coingeckoPage(wallet, 2026, one.next as any, now, 1);
    const b = two.swaps.find((s) => s.signature === "B")!;
    assert.deepEqual([b.sold.mint, b.sold.amount, b.received.mint, b.received.amount], [WIF, 5, PENGU, 300]);
    assert.ok(two.swaps.some((s) => s.signature === "C"));
    assert.equal(two.next?.stage, "rpc"); // CoinGecko's history is exhausted; older swaps come from the RPC
  } finally {
    globalThis.fetch = real;
  }
});

test("pickSignatures: skips CoinGecko's range and failures, stops at the year's start or when full", () => {
  const s = (signature: string, blockTime: number, err: unknown = null) => ({ signature, blockTime, err });
  const sigs = [s("new", 500), s("a", 400), s("failed", 350, { InstructionError: 1 }), s("b", 300), s("c", 200), s("lastYear", 50)];
  // cut 450: "new" is CoinGecko's; start 100: "lastYear" ends the history
  assert.deepEqual(pickSignatures(sigs, 450, 100, 10, 1000), { picked: ["a", "b", "c"], scanned: 5, last: "c", reached: 100, done: true });
  // room for 2: stops after "b", resumes before it next time
  assert.deepEqual(pickSignatures(sigs, 450, 100, 2, 1000), { picked: ["a", "b"], scanned: 4, last: "b", reached: 300, done: false });
  // scan limit reached before the year's start
  assert.deepEqual(pickSignatures(sigs, 450, 100, 10, 2), { picked: ["a"], scanned: 2, last: "a", reached: 400, done: false });
});

test("decodeCursor: round-trips both stages, refuses anything malformed", () => {
  const { tx_hash, block_timestamp, from_token_address, to_token_address, from_token_amount, to_token_amount, price_from_in_usd, price_to_in_usd, is_anomalous } = rows[0];
  const row = { tx_hash, block_timestamp, from_token_address, to_token_address, from_token_amount, to_token_amount, price_from_in_usd, price_to_in_usd, is_anomalous };
  const cg = { stage: "cg" as const, to: 1_797_000_000, pages: 3, page: "abc", carry: [row] };
  assert.deepEqual(decodeCursor(encodeCursor(cg)), cg);
  assert.deepEqual(decodeCursor(encodeCursor({ ...cg, carry: [rows[0]] })), cg); // fields it doesn't use are dropped
  const rpcC = { stage: "rpc" as const, scanned: 40, before: rows[0].tx_hash };
  assert.deepEqual(decodeCursor(encodeCursor(rpcC)), rpcC);
  assert.equal(decodeCursor("not base64 json"), null);
  assert.equal(decodeCursor(encodeCursor({ stage: "rpc", scanned: -1 } as any)), null);
  assert.equal(decodeCursor(encodeCursor({ stage: "rpc", scanned: 1, before: "x" } as any)), null);
  assert.equal(decodeCursor(encodeCursor({ ...cg, carry: [{ ...rows[0], from_token_amount: "lots" }] })), null);
});

test("historyRows: values in USD and in the currency at the swap's rate; non-swaps listed", async () => {
  const { historyRows } = await import("../web/src/lib/history.ts");
  const leg = (symbol: string, amount: number, priceUsd: number | null) => ({ mint: symbol + "mint", symbol, amount, priceUsd });
  const swap = { signature: "S1", time: 1_797_280_118, sold: leg("WIF", 2, 0.1), received: leg("PENGU", 100, null), source: "rpc" as const, anomalous: false, fx: { rate: 0.9, timeUtc: 1_797_280_200 } };
  const [r, skip] = historyRows([swap], ["T1"], "eur");
  assert.equal(r.sold_value_usd, 0.2);
  assert.ok(Math.abs((r.sold_value_in_currency as number) - 0.18) < 1e-12);
  assert.equal(r.received_value_usd, null);
  assert.equal(r.received_value_in_currency, null);
  assert.match(r.notes as string, /No CoinGecko price for PENGU/);
  assert.equal(r.price_source, "CoinGecko 1-minute candle before the swap");
  assert.deepEqual([skip.signature, skip.type, skip.sold_amount], ["T1", "not a swap", null]);
  assert.deepEqual(Object.keys(skip), Object.keys(r)); // same columns, so the CSV stays rectangular
});

test("coingeckoPage on an EVM wallet: each network in turn, swaps tagged, no RPC stage", async () => {
  const { EVM_NETWORKS } = await import("../src/coingecko.ts");
  const evm = "0x" + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join(""); // fresh: the disk cache must not answer
  const A = "0x" + "a".repeat(40), B = "0x" + "b".repeat(40);
  const tx = (n: string) => "0x" + n.repeat(64);
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const net = new URL(url).pathname.split("/networks/")[1].split("/")[0];
    asked.push(net);
    const sp = new URL(url).searchParams, at = Date.parse("2026-12-01T00:00:00Z") / 1000;
    const data = net === "base" && Number(sp.get("from")) <= at && at <= Number(sp.get("to")) ? [{ attributes: { tx_hash: tx("1"), block_timestamp: "2026-12-01T00:00:00Z", from_token_address: A, to_token_address: B, from_token_amount: "1", to_token_amount: "2", price_from_in_usd: "3", price_to_in_usd: "1.5" } }] : [];
    return new Response(JSON.stringify({ data, meta: { next_cursor: null } }));
  }) as typeof fetch;
  try {
    const now = Date.parse("2026-12-15T00:00:00Z") / 1000;
    let c: any = { stage: "cg", to: now, pages: 0, net: 0 };
    const swaps: any[] = [];
    for (let i = 0; c && i < 200; i++) {
      assert.equal(c.stage, "cg");
      const p = await coingeckoPage(evm, 2026, c, now, 20);
      swaps.push(...p.swaps);
      c = p.next;
    }
    assert.equal(c, null);
    assert.deepEqual([...new Set(asked)], [...EVM_NETWORKS]);
    assert.deepEqual(swaps.map((s) => [s.network, s.sold.mint, s.received.amount]), [["base", A, 2]]);
    assert.deepEqual(decodeCursor(encodeCursor({ stage: "cg", to: 5, pages: 0, net: 2 })), { stage: "cg", to: 5, pages: 0, net: 2 });
    assert.equal(decodeCursor(encodeCursor({ stage: "cg", to: 5, pages: 0, net: 99 } as any)), null);
  } finally {
    globalThis.fetch = real;
  }
});

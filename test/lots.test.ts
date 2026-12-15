import { test } from "node:test";
import assert from "node:assert/strict";
import { taxEvents } from "../web/src/lib/lots.ts";

export const leg = (symbol: string, amount: number, priceUsd: number | null) => ({ mint: symbol, symbol, amount, priceUsd });
export const swap = (signature: string, time: number, sold: ReturnType<typeof leg>, received: ReturnType<typeof leg>, rate: number | null = 1) =>
  ({ signature, time, sold, received, source: "coingecko" as const, anomalous: false, fx: rate == null ? null : { rate, timeUtc: time } });

test("taxEvents: each swap disposes and acquires at one value, oldest first, in the report's currency", () => {
  const e = taxEvents([
    swap("sell", 200, leg("WIF", 4, 2), leg("USDC", 7.9, 1), 0.9), // newest first, as the history comes
    swap("buy", 100, leg("SOL", 0.1, 100), leg("WIF", 10, null), 0.9), // WIF unpriced: valued by the SOL paid
  ]);
  assert.deepEqual(e.map((x) => [x.signature, x.kind, x.mint, x.amount]), [["buy", "dispose", "SOL", 0.1], ["buy", "acquire", "WIF", 10], ["sell", "dispose", "WIF", 4], ["sell", "acquire", "USDC", 7.9]]);
  assert.ok(Math.abs(e[1].value! - 9) < 1e-9); // 0.1 SOL × $100 × 0.9
  assert.ok(Math.abs(e[2].value! - 7.11) < 1e-9); // received side preferred: 7.9 × $1 × 0.9
});

test("taxEvents: no price on either side, or no exchange rate, gives an unknown value, not zero", () => {
  const [d, a] = taxEvents([swap("x", 1, leg("A", 1, null), leg("B", 1, null))]);
  assert.equal(d.value, null); assert.equal(a.value, null);
  assert.equal(taxEvents([swap("y", 1, leg("A", 1, 5), leg("B", 1, 5), null)])[0].value, null);
});

import { averageCost, fifo, isLongTerm, totals } from "../web/src/lib/lots.ts";
const DAY = 86400, T0 = Date.UTC(2025, 2, 10) / 1000; // 10 Mar 2025
const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("isLongTerm: more than one year, counted from the day after acquisition (IRS FAQ Q6)", () => {
  assert.equal(isLongTerm(T0, T0 + 365 * DAY), false); // 10 Mar 2026: exactly one year
  assert.equal(isLongTerm(T0, T0 + 366 * DAY), true); // 11 Mar 2026
  assert.equal(isLongTerm(T0 + DAY - 1, T0 + 366 * DAY), true); // times of day don't matter, dates do
});

test("fifo: oldest lot first, partial lots split pro rata, shortfall is an unknown-cost row", () => {
  const rows = fifo(taxEvents([
    swap("b1", T0, leg("USDC", 10, 1), leg("WIF", 10, 1)), // 10 WIF at $1
    swap("b2", T0 + 400 * DAY, leg("USDC", 30, 1), leg("WIF", 10, 3)), // 10 WIF at $3
    swap("s1", T0 + 420 * DAY, leg("WIF", 15, 2), leg("USDC", 30, 1)), // sell 15 for $30
    swap("s2", T0 + 430 * DAY, leg("WIF", 8, 2), leg("USDC", 16, 1)), // sell 8: 5 left, 3 unknown
  ])).filter((r) => r.mint === "WIF");
  assert.deepEqual(rows.map((r) => [r.signature, r.lot?.signature ?? null, r.amount, r.term]),
    [["s1", "b1", 10, "long"], ["s1", "b2", 5, "short"], ["s2", "b2", 5, "short"], ["s2", null, 3, "unknown"]]);
  near(rows[0].gain, 20 - 10); near(rows[1].gain, 10 - 15); near(rows[2].gain, 10 - 15);
  assert.equal(rows[3].cost, null); assert.equal(rows[3].gain, null); near(rows[3].proceeds, 6);
  // matched quantity always equals the quantity sold; costs are never negative
  assert.equal(rows.reduce((s, r) => s + r.amount, 0), 23);
  assert.ok(rows.every((r) => r.cost == null || r.cost >= 0));
  const t = totals(rows);
  near(t.long, 10); near(t.short, -10); near(t.net, 0); assert.equal(t.unknown, 1);
});

test("fifo: the USDC paid in a buy is itself disposed of, from an unknown lot when it came in by transfer", () => {
  const [r] = fifo(taxEvents([swap("b", T0, leg("USDC", 10, 1), leg("WIF", 10, 1))]));
  assert.deepEqual([r.mint, r.lot, r.term], ["USDC", null, "unknown"]);
});

test("averageCost: pooled cost of the year's buys; matched quantity equals quantity sold", () => {
  const rows = averageCost(taxEvents([
    swap("b1", T0, leg("USDC", 10, 1), leg("WIF", 10, 1)),
    swap("b2", T0 + DAY, leg("USDC", 30, 1), leg("WIF", 10, 3)),
    swap("s1", T0 + 2 * DAY, leg("WIF", 15, 2), leg("USDC", 30, 1)),
  ])).filter((r) => r.mint === "WIF");
  assert.equal(rows.length, 1);
  near(rows[0].cost, 15 * 2); near(rows[0].gain, 0); // average $2
});

import { form8949Rows, recordSwap, PROFILES } from "../web/src/lib/lots.ts";

test("taxEvents(usd): a US report values swaps in dollars whatever currency they were loaded in", () => {
  const [d] = taxEvents([swap("x", 1, leg("A", 2, 3), leg("B", 1, 6), 0.9)], true);
  near(d.value, 6);
});

test("recordSwap: a session harvest record becomes a swap the report can match", () => {
  const s = recordSwap({ date_utc: "2026-12-14T20:28:38.000Z", signature: "S", sold_mint: "W", sold_symbol: "WIF", sold_amount: 1, sold_price_usd_coingecko: 0.1, received_mint: "P", received_symbol: "PENGU", received_amount: 30, received_price_usd_coingecko: 0.003, fx_rate_usd_to_currency: null, fx_rate_time_utc: null } as never);
  assert.deepEqual([s.time, s.sold.mint, s.received.amount, s.fx], [Date.UTC(2026, 11, 14, 20, 28, 38) / 1000, "W", 30, null]);
});

test("form8949Rows: US dates, cents, the right part, unknowns left blank", () => {
  const rows = fifo(taxEvents([
    swap("b", T0, leg("USDC", 10, 1), leg("WIF", 10, 1)),
    swap("s", T0 + 400 * DAY, leg("WIF", 12, 1.234567), leg("USDC", 14.814804, 1)),
  ], true)).filter((r) => r.mint === "WIF");
  const [long, unknown] = form8949Rows(rows);
  assert.deepEqual(Object.values(long), ["II (long-term)", "10 WIF", "03/10/2025", "04/14/2026", 12.35, 10, 2.35]);
  assert.deepEqual(Object.values(unknown), ["Unknown", "2 WIF", null, "04/14/2026", 2.47, null, null]);
  assert.equal(PROFILES.us.match, fifo);
});

import { moveEvent, mergeEvents } from "../web/src/lib/lots.ts";
test("fifo with moves: a transfer between the user's wallets keeps the purchase cost and date", () => {
  const A = taxEvents([swap("buy", T0, leg("USDC", 50, 1), leg("SOL", 0.5, 100))], true, "A"); // A buys 0.5 SOL for $50
  const move = moveEvent({ signature: "mv", time: T0 + DAY, mint: "SOL", amount: 0.2, from: "A", to: "B" });
  const B = taxEvents([swap("sell", T0 + 400 * DAY, leg("SOL", 0.3, 150), leg("USDC", 45, 1))], true, "B"); // B sells 0.3
  const rows = fifo(mergeEvents(A, [move], B)).filter((r) => r.mint === "SOL");
  // 0.2 came from A's purchase: its cost ($40) and date (long term); 0.1 has no known origin.
  assert.deepEqual(rows.map((r) => [r.wallet, r.lot?.signature ?? null, +r.amount.toFixed(9), r.term]), [["B", "buy", 0.2, "long"], ["B", null, 0.1, "unknown"]]);
  near(rows[0].cost, 20); near(rows[0].proceeds, 30); near(rows[0].gain, 10);
  // Without the move, B's whole sale would be unknown; with it, A keeps only the rest of its lot.
  const left = fifo(mergeEvents(A, [move], taxEvents([swap("s2", T0 + 2 * DAY, leg("SOL", 0.3, 100), leg("USDC", 30, 1))], true, "A"))).filter((r) => r.mint === "SOL");
  assert.deepEqual(left.map((r) => [r.lot?.signature ?? null, +r.amount.toFixed(9)]), [["buy", 0.3]]);
});
test("fifo: received lots slot in by acquisition date; unknown ones first", () => {
  const evs = mergeEvents(
    taxEvents([swap("a1", T0, leg("USDC", 1, 1), leg("X", 1, 1))], true, "A"),
    taxEvents([swap("b1", T0 + DAY, leg("USDC", 2, 1), leg("X", 1, 2))], true, "B"),
    [moveEvent({ signature: "m", time: T0 + 2 * DAY, mint: "X", amount: 1, from: "A", to: "B" })],
    taxEvents([swap("s", T0 + 3 * DAY, leg("X", 2, 5), leg("USDC", 10, 1))], true, "B"),
  );
  assert.deepEqual(fifo(evs).filter((r) => r.mint === "X").map((r) => r.lot?.signature), ["a1", "b1"]); // a1 is older, so first
});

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

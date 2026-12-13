import { test } from "node:test";
import assert from "node:assert/strict";
import { pickLosers, returnCorrelation, MIN_OVERLAP_DAYS } from "../src/harvest.ts";

// valueUsd = balance × price
const h = (mint: string, coinId: string | null, priceUsd: number, balance = 10) => ({
  mint, coinId, symbol: mint, name: mint, balance, balanceRaw: String(balance), priceUsd, valueUsd: balance * priceUsd,
});
const p = (mint: string, avgBuyUsd: number | null, netBought = 10) => ({ mint, realizedUsd: 0, avgBuyUsd, netBought });

test("pickLosers: keeps only real losses; drops gains, stablecoins, dust, missing PnL; biggest loss first", () => {
  const holdings = [h("A", "a", 10), h("B", "b", 5), h("USDT", "tether", 0.99), h("D", "d", 0.01), h("G", "g", 2), h("N", null, 3)];
  const pnl = [p("A", 12), p("B", 20), p("USDT", 1), p("D", 1), p("G", 1), p("N", null)];
  const losers = pickLosers(holdings, pnl, new Set(["tether"]));
  assert.deepEqual(losers.map((l) => [l.mint, l.lossUsd]), [["B", -150], ["A", -20]]);
});

test("pickLosers: loss is on the held balance, not the net traded amount", () => {
  // 1000 bought net through trades, only 10 still held: loss = 10 × (5 − 20)
  const [l] = pickLosers([h("A", "a", 5)], [p("A", 20, 1000)], new Set());
  assert.equal(l.lossUsd, -150);
});

const DAY = 86400;
const series = (closes: number[], start = 1_700_000_000) => closes.map((c, i) => [start + i * DAY, c] as [number, number]);

test("returnCorrelation: identical moves = 1, opposite moves = -1", () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 * (1 + 0.05 * Math.sin(i)));
  const r1 = returnCorrelation(series(up), series(up.map((v) => v * 3)));
  assert.ok(r1 && Math.abs(r1.r - 1) < 1e-9);
  const inverse = returnCorrelation(series(up), series(up.map((v) => 1 / v)));
  assert.ok(inverse && Math.abs(inverse.r + 1) < 1e-9);
});

test("returnCorrelation: refuses to answer on too little overlap or across gaps", () => {
  const few = Array.from({ length: MIN_OVERLAP_DAYS }, (_, i) => 1 + i);
  assert.equal(returnCorrelation(series(few), series(few)), null); // n = MIN_OVERLAP_DAYS - 1 returns
  // every other day missing: no consecutive days, so no returns at all
  const gappy = series(Array.from({ length: 40 }, (_, i) => 1 + i)).filter((_, i) => i % 2 === 0);
  assert.equal(returnCorrelation(gappy, gappy), null);
});

test("pickLosers: flags a balance larger than what was bought through trades", () => {
  const holdings = [h("A", "a", 5), h("B", "b", 5), h("C", "c", 5)];
  // A: held 10, bought 10. B: held 10, bought 4 (rest transferred in). C: sold more than bought.
  const losers = pickLosers(holdings, [p("A", 20, 10), p("B", 20, 4), p("C", 20, -3)], new Set());
  assert.deepEqual(losers.map((l) => [l.mint, l.basisPartial]), [["A", false], ["B", true], ["C", true]]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { pickLosers, returnCorrelation, MIN_OVERLAP_DAYS } from "../src/harvest.ts";

const h = (mint: string, coinId: string | null, valueUsd: number) => ({
  mint, coinId, symbol: mint, name: mint, balance: 1, balanceRaw: "1", priceUsd: valueUsd, valueUsd,
});
const p = (mint: string, unrealizedUsd: number | null) => ({ mint, unrealizedUsd, realizedUsd: 0, avgBuyUsd: 1 });

test("pickLosers: keeps only real losses; drops gains, stablecoins, dust, missing PnL; biggest loss first", () => {
  const holdings = [h("A", "a", 100), h("B", "b", 50), h("USDT", "tether", 1000), h("D", "d", 0.5), h("G", "g", 10), h("N", null, 20)];
  const pnl = [p("A", -40), p("B", -90), p("USDT", -5), p("D", -3), p("G", 12), p("N", null)];
  const losers = pickLosers(holdings, pnl, new Set(["tether"]));
  assert.deepEqual(losers.map((l) => l.mint), ["B", "A"]);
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

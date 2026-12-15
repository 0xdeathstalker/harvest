import { test } from "node:test";
import assert from "node:assert/strict";
import { pickLosers, realisedPnl, returnCorrelation, MIN_OVERLAP_DAYS } from "../src/harvest.ts";

// valueUsd = balance × price
const h = (mint: string, coinId: string | null, priceUsd: number, balance = 10, network = "solana") => ({
  network, mint, coinId, symbol: mint, name: mint, balance, balanceRaw: String(balance), priceUsd, valueUsd: balance * priceUsd,
});
const p = (mint: string, avgBuyUsd: number | null, bought = 10, sold = 0, avgSellUsd: number | null = null, network = "solana") => ({ network, mint, avgBuyUsd, avgSellUsd, bought, sold });

test("pickLosers: keeps only real losses; drops gains, stablecoins, dust, missing PnL; biggest loss first", () => {
  const holdings = [h("A", "a", 10), h("B", "b", 5), h("USDT", "tether", 0.99), h("D", "d", 0.009), h("G", "g", 2), h("N", null, 3)];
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
  const losers = pickLosers(holdings, [p("A", 20, 10), p("B", 20, 4), p("C", 20, 5, 8)], new Set());
  assert.deepEqual(losers.map((l) => [l.mint, l.basisPartial]), [["A", false], ["B", true], ["C", true]]);
});

test("realisedPnl: matched buys and sells only; unbought sales, stablecoins and unsold tokens add nothing", () => {
  assert.deepEqual(realisedPnl([p("A", 2, 100, 40, 3)], new Set()), { usd: 40, partial: 0 });
  // sold 100 but bought 10: profit on 10, not on the 90 that were transferred in
  assert.deepEqual(realisedPnl([p("B", 2, 10, 100, 3)], new Set()), { usd: 10, partial: 1 });
  // received only by transfer, then sold: no cost known, so no profit claimed
  assert.deepEqual(realisedPnl([p("C", null, 0, 50, 3)], new Set()), { usd: 0, partial: 1 });
  assert.deepEqual(realisedPnl([p("USDT", 1, 10, 1000, 2), p("D", 2, 10)], new Set(["solana USDT"])), { usd: 0, partial: 0 });
  assert.equal(realisedPnl([p("E", 5, 10, 10, 3)], new Set()).usd, -20);
});

test("pickLosers (plan 016): a token is matched on its own network; EVM addresses ignore case", () => {
  // Same address on two chains (CREATE2 deployments): each holding takes its own chain's average buy.
  const holdings = [h("0xAbC", "x", 5, 10, "eth"), h("0xabc", "x", 5, 10, "base")];
  const pnl = [p("0xabc", 20, 10, 0, null, "eth"), p("0xabc", 4, 10, 0, null, "base")];
  const losers = pickLosers(holdings, pnl, new Set());
  assert.deepEqual(losers.map((l) => [l.network, l.lossUsd]), [["eth", -150]]); // base is in profit
  // Solana addresses are case-sensitive: no match across case
  assert.equal(pickLosers([h("Abc", "y", 5)], [p("abc", 20)], new Set()).length, 0);
  assert.deepEqual(realisedPnl([p("0xUSD", 1, 10, 10, 2, "base")], new Set(["base 0xusd"])), { usd: 0, partial: 0 });
});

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

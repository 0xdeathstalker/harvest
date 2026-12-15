import { test } from "node:test";
import assert from "node:assert/strict";
import { fiatPerUsd, nearest } from "../src/fx.ts";

test("fiatPerUsd: cross rate through BTC, fiat only", () => {
  const list = fiatPerUsd({
    usd: { name: "US Dollar", unit: "$", value: 44_071.117, type: "fiat" },
    eur: { name: "Euro", unit: "€", value: 41_063.704, type: "fiat" },
    eth: { name: "Ether", unit: "ETH", value: 15.2, type: "crypto" },
  });
  assert.deepEqual(list.map((c) => c.code), ["usd", "eur"]);
  assert.equal(list[0].perUsd, 1);
  assert.ok(Math.abs(list[1].perUsd - 0.93176) < 1e-5);
  assert.throws(() => fiatPerUsd({ eur: { name: "Euro", unit: "€", value: 1, type: "fiat" } }));
});

test("nearest: closest point within the limit, else null", () => {
  const pts: [number, number][] = [[1_000_000, 1], [1_300_000, 2], [1_600_000, 3]]; // ms
  assert.deepEqual(nearest(pts, 1_290), [1_300_000, 2]);
  assert.deepEqual(nearest(pts, 1_600 + 3600), [1_600_000, 3]); // exactly an hour away still counts
  assert.equal(nearest(pts, 1_600 + 3601), null);
  assert.equal(nearest([], 1_000), null);
});

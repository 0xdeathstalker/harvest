import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { joinTradeRows, type TradeRow } from "../src/history.ts";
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

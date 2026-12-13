import { test } from "node:test";
import assert from "node:assert/strict";
import { checkQuote, amountFromPercent, swapRequestBody } from "../src/swap.ts";
import { WSOL } from "../src/record.ts";

const safe = { mintAuthority: "no", freezeAuthority: "no", honeypot: "unknown", gtScore: 80 };

test("checkQuote: clean swap is ok", () => {
  assert.deepEqual(checkQuote(0.005, 100, 99, safe), { verdict: "ok", reasons: [] });
});

test("checkQuote: impact thresholds (fraction units) warn then block", () => {
  assert.equal(checkQuote(0.03, 100, 99, safe).verdict, "warn");
  assert.equal(checkQuote(0.06, 100, 99, safe).verdict, "block");
});

test("checkQuote: receiving well below market value warns", () => {
  const c = checkQuote(0.001, 100, 95, safe);
  assert.equal(c.verdict, "warn");
  assert.match(c.reasons[0], /5\.00% less/);
});

test("checkQuote: active mint/freeze authority or honeypot blocks", () => {
  assert.equal(checkQuote(0, 100, 100, { ...safe, mintAuthority: "yes" }).verdict, "block");
  assert.equal(checkQuote(0, 100, 100, { ...safe, freezeAuthority: "yes" }).verdict, "block");
  assert.equal(checkQuote(0, 100, 100, { ...safe, honeypot: "yes" }).verdict, "block");
});

test("amountFromPercent: integer maths, no float rounding on large raw balances", () => {
  const big = "123456789012345678901"; // beyond Number precision
  assert.equal(amountFromPercent(big, 100), big);
  assert.equal(amountFromPercent(big, 50), "61728394506172839450");
  assert.equal(amountFromPercent("3", 25), "0");
  assert.throws(() => amountFromPercent("1.5", 50));
  assert.throws(() => amountFromPercent("100", 33));
});

test("swapRequestBody: selling WSOL spends the wrapped balance; swaps into SOL still unwrap", () => {
  const other = "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump";
  assert.equal(swapRequestBody({ inputMint: WSOL, outputMint: other }, "w").wrapAndUnwrapSol, false);
  assert.equal(swapRequestBody({ inputMint: other, outputMint: WSOL }, "w").wrapAndUnwrapSol, true);
});

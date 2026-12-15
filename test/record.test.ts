import { test } from "node:test";
import assert from "node:assert/strict";
import { fillFromTx, priceAt, buildRecord, detectSwapMints, WSOL } from "../src/record.ts";
import { csvField, toCsv } from "../web/src/lib/csv.ts";

const W = "Wa11et1111111111111111111111111111111111111";
const PNUT = "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump";
const MOO = "ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY";
const bal = (accountIndex: number, mint: string, amount: string) => ({ accountIndex, mint, owner: W, uiTokenAmount: { uiAmountString: amount } });
const tx = (meta: any, keys: any[] = [{ pubkey: W }]) => ({ blockTime: 1_797_000_030, transaction: { message: { accountKeys: keys } }, meta: { err: null, fee: 5_000, ...meta } });

test("fillFromTx: token -> token; new twin account rent and fee not counted", () => {
  const t = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000 - 2_039_280, 0, 2_039_280],
    preTokenBalances: [bal(1, PNUT, "100")],
    postTokenBalances: [bal(1, PNUT, "0"), bal(2, MOO, "88.5")],
  });
  assert.deepEqual(fillFromTx(t, W, PNUT, MOO), { blockTime: 1_797_000_030, inAmount: 100, outAmount: 88.5, feeSol: 0.000005 });
});

// Balances from two mainnet transactions of 14 Dec 2026, when opening an account locked 754,475 lamports (plan 012).
test("balanceDeltas: account deposits come from the transaction, not a fixed amount", () => {
  const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", PENGU = "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv";
  const buy = tx({ fee: 10_000, preBalances: [5_000_000, 0], postBalances: [1_735_525, 754_475], preTokenBalances: [], postTokenBalances: [bal(1, WIF, "1.308692")] });
  assert.deepEqual(detectSwapMints(buy, W), { inMint: WSOL, outMint: WIF });
  assert.equal(fillFromTx(buy, W, WSOL, WIF).inAmount, 0.0025);
  const harvest = tx({
    fee: 276_878, preBalances: [1_735_525, 754_475, 0], postBalances: [704_172, 754_475, 754_475],
    preTokenBalances: [bal(1, WIF, "1.308692")], postTokenBalances: [bal(1, WIF, "0.981519"), bal(2, PENGU, "11.567132")],
  });
  assert.deepEqual(detectSwapMints(harvest, W), { inMint: WIF, outMint: PENGU });
  // Made-up case: selling 0.25 SOL from a wrapped account that closes. Its deposit returns to the wallet and isn't income.
  const unwrap = tx({ preBalances: [1_000_000_000, 250_754_475, 754_475], postBalances: [1_000_000_000 - 5_000 + 754_475, 0, 754_475], preTokenBalances: [bal(1, WSOL, "0.25"), bal(2, WIF, "0")], postTokenBalances: [bal(2, WIF, "9")] });
  assert.equal(fillFromTx(unwrap, W, WSOL, WIF).inAmount, 0.25);
});

test("fillFromTx: token -> SOL counts native SOL received", () => {
  const t = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 + 250_000_000 - 5_000],
    preTokenBalances: [bal(1, PNUT, "100")], postTokenBalances: [bal(1, PNUT, "0")],
  });
  const f = fillFromTx(t, W, PNUT, WSOL);
  assert.equal(f.inAmount, 100);
  assert.equal(f.outAmount, 0.25);
});

test("detectSwapMints + rounding: finds the 1-in-1-out pair; float noise removed", () => {
  const t = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000],
    preTokenBalances: [bal(1, PNUT, "1550.631964"), bal(2, MOO, "0.1")],
    postTokenBalances: [bal(1, PNUT, "0"), bal(2, MOO, "0.3")],
  });
  assert.deepEqual(detectSwapMints(t, W), { inMint: PNUT, outMint: MOO });
  const f = fillFromTx(t, W, PNUT, MOO);
  assert.equal(f.inAmount, 1550.631964);
  assert.equal(f.outAmount, 0.2); // 0.3 - 0.1 is 0.19999999999999998 in floats
});

test("fillFromTx: rejects failed tx and tx that isn't this swap", () => {
  const base = { preBalances: [1], postBalances: [1], preTokenBalances: [], postTokenBalances: [] };
  assert.throws(() => fillFromTx(tx({ ...base, err: { InstructionError: [] } }), W, PNUT, MOO), /failed/);
  assert.throws(() => fillFromTx(tx(base), W, PNUT, MOO), /not a swap/);
});

test("priceAt: excludes the swap's own minute, accepts gaps under 1h, refuses older", () => {
  const ts = 1_797_000_030; // minute starts at 1_797_000_000
  const candles = [[1_797_000_000, 0, 0, 0, 9.99, 0], [1_796_999_940, 0, 0, 0, 1.5, 0], [1_796_999_880, 0, 0, 0, 1.4, 0]];
  assert.equal(priceAt(candles, ts), 1.5); // own-minute candle ignored, newest earlier one used
  assert.equal(priceAt([[ts - 3000 - 30, 0, 0, 0, 2, 0]], ts), 2);
  assert.equal(priceAt([[ts - 4000, 0, 0, 0, 2, 0]], ts), null);
  assert.equal(priceAt([], ts), null);
});

test("buildRecord: loss maths, and missing prices leave fields empty with a note", () => {
  const fill = { blockTime: 1_797_000_030, inAmount: 100, outAmount: 88.5, feeSol: 0.000005 };
  const r = buildRecord("sig", W, fill, { mint: PNUT, symbol: "Pnut", priceUsd: 0.02 }, { mint: MOO, symbol: "MOODENG", priceUsd: 0.0225 }, 0.05);
  assert.equal(r.proceeds_usd, 2);
  assert.equal(r.cost_basis_usd, 5);
  assert.equal(r.realised_pnl_usd, -3);
  assert.ok(Math.abs(r.received_value_usd! - 1.99125) < 1e-12);
  const m = buildRecord("sig", W, fill, { mint: PNUT, symbol: "Pnut", priceUsd: null }, { mint: MOO, symbol: "MOODENG", priceUsd: 0.0225 }, 0.05);
  assert.equal(m.proceeds_usd, null);
  assert.equal(m.realised_pnl_usd, null);
  assert.match(m.notes, /No CoinGecko price for Pnut/);
  assert.equal(r.currency, "usd");
  assert.equal(r.realised_pnl_in_currency, -3);
});

test("buildRecord: amounts in the user's currency at the swap's rate", () => {
  const fill = { blockTime: 1_797_000_030, inAmount: 100, outAmount: 88.5, feeSol: 0.000005 };
  const sides = [{ mint: PNUT, symbol: "Pnut", priceUsd: 0.02 }, { mint: MOO, symbol: "MOODENG", priceUsd: 0.0225 }] as const;
  const e = buildRecord("sig", W, fill, sides[0], sides[1], 0.05, { currency: "eur", rate: 0.9, timeUtc: 1_797_000_000 });
  assert.equal(e.currency, "eur");
  assert.ok(Math.abs(e.proceeds_in_currency! - 1.8) < 1e-12);
  assert.ok(Math.abs(e.cost_basis_in_currency! - 4.5) < 1e-12);
  assert.ok(Math.abs(e.realised_pnl_in_currency! - -2.7) < 1e-12);
  assert.equal(e.realised_pnl_usd, -3); // USD columns unchanged
  assert.equal(e.fx_rate_time_utc, "2026-12-11T14:40:00.000Z");
  const n = buildRecord("sig", W, fill, sides[0], sides[1], 0.05, { currency: "eur", rate: null, timeUtc: null });
  assert.equal(n.realised_pnl_in_currency, null);
  assert.equal(n.realised_pnl_usd, -3);
  assert.match(n.notes, /No exchange rate to EUR/);
});

test("csv: quoting, formula-injection guard, header lines", () => {
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvField("-3"), `"'-3"`); // a string that looks like a formula start
  assert.equal(csvField(-3), "-3"); // real numbers stay numeric
  assert.equal(csvField(null), '""');
  const out = toCsv([{ a: 1, b: "x" }], { wallet: W, generatedAt: "2026-12-13T00:00:00Z" });
  const lines = out.trimEnd().split("\r\n");
  assert.equal(lines[0], "# Estimate, not tax advice. Check your jurisdiction.");
  assert.equal(lines[1], "# Data by Coingecko API");
  assert.equal(lines[4], '"a","b"'); // no currency note: no *_in_currency column
  assert.equal(lines[5], '1,"x"');
  const cur = toCsv([{ v_in_currency: 1 }], { wallet: W, generatedAt: "x", notes: ["Method: FIFO"] }).split("\r\n");
  assert.match(cur[2], /in_currency columns/);
  assert.equal(cur[3], "# Method: FIFO");
});

// Shape of a real mainnet swap (UQ1j5sCp…, 14 Dec 2026): MEFN for USDC, plus a 3,830-lamport tip on top of the fee.
test("detectSwapMints: token for token with a small SOL tip is still a swap; the tip isn't a leg", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const t = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000 - 3_830],
    preTokenBalances: [bal(1, PNUT, "210.563971"), bal(2, USDC, "4759.201451")],
    postTokenBalances: [bal(1, PNUT, "7.699203"), bal(2, USDC, "4764.901604")],
  });
  assert.deepEqual(detectSwapMints(t, W), { inMint: PNUT, outMint: USDC });
  const f = fillFromTx(t, W, PNUT, USDC);
  assert.deepEqual([f.inAmount, f.outAmount], [202.864768, 5.700153]);
});

// Shape of a real mainnet swap (YxnLCqdF…, 12 Dec 2026): a token sold for 0.0608 SOL, with 0.000082 USDC of route dust left behind.
test("detectSwapMints: SOL received is a real leg, never a tip; dust beside it makes the swap ambiguous", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const t = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000 + 60_827_191],
    preTokenBalances: [bal(1, PNUT, "26.87283105"), bal(2, USDC, "1")],
    postTokenBalances: [bal(1, PNUT, "0"), bal(2, USDC, "1.000082")],
  });
  assert.equal(detectSwapMints(t, W), null); // not "PNUT for 0.000082 USDC"
  // A tip is small: SOL paid beyond 0.01 is a real leg, so the same shape with SOL spent isn't read as token for token either.
  const big = tx({
    preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000 - 50_000_000],
    preTokenBalances: [bal(1, PNUT, "10"), bal(2, USDC, "1")],
    postTokenBalances: [bal(1, PNUT, "0"), bal(2, USDC, "9")],
  });
  assert.equal(detectSwapMints(big, W), null);
});

import { movesFromTx } from "../src/history.ts";
// Shape of the user's real funding transfer (JzHTTD7w…, 14 Dec 2026): 0.005 SOL from one of their wallets to another.
test("movesFromTx: a transfer between the user's wallets is a move of the amount received; a swap moves nothing", () => {
  const B = "B0b1111111111111111111111111111111111111111";
  const t = tx({ preBalances: [1_000_000_000, 0], postBalances: [1_000_000_000 - 5_000 - 5_000_000, 5_000_000], preTokenBalances: [], postTokenBalances: [] }, [{ pubkey: B }, { pubkey: W }]);
  assert.deepEqual(movesFromTx(t, [W, B], "S"), [{ signature: "S", time: 1_797_000_030, mint: WSOL, amount: 0.005, from: B, to: W }]);
  assert.deepEqual(movesFromTx(t, [W], "S"), []); // only one of the wallets: nothing between them
  assert.deepEqual(movesFromTx({ ...t, meta: { ...t.meta, err: { x: 1 } } }, [W, B], "S"), []); // failed
  const swap = tx({ preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5_000 - 100_000_000], preTokenBalances: [bal(1, PNUT, "0")], postTokenBalances: [bal(1, PNUT, "50")] });
  assert.deepEqual(movesFromTx(swap, [W, B], "X"), []);
});

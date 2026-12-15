import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lpMoveFromTx } from "../src/lp.ts";

// Real mainnet adds and removes, with CoinGecko's liquidity_events row for each (fetched 15 Dec 2026).
const fixtures: { event: any; tx: any }[] = JSON.parse(readFileSync(new URL("./fixtures/lp-moves.json", import.meta.url), "utf8"));
const WSOL = "So11111111111111111111111111111111111111112";

test("lpMoveFromTx: every fixture classified as CoinGecko says, amounts agree", () => {
  assert.equal(fixtures.length, 8);
  for (const { event: e, tx } of fixtures) {
    const m = lpMoveFromTx(tx, e.tx_from_address);
    assert.ok(m, e.tx_hash);
    assert.equal(m.kind, e.kind, e.tx_hash);
    assert.equal(m.dex, e.dex === "pumpswap" ? "PumpSwap" : "Meteora DAMM v2");
    const base = m.tokens.find((t) => t.mint === e.base_token_address)!;
    assert.ok(Math.abs(base.amount / Number(e.base_token_amount) - 1) < 1e-9, `${e.tx_hash} base`);
    const sol = m.tokens.find((t) => t.mint === WSOL)!.amount;
    // 5RTx…: the remover kept 0.0034 SOL; the 121.88 SOL CoinGecko reports left the signer's wallet in the same transaction
    if (!e.tx_hash.startsWith("5RTx")) assert.ok(Math.abs(sol - Number(e.quote_token_amount)) < 0.005, `${e.tx_hash} sol ${sol}`); // rent
    if (e.dex === "meteora-damm-v2") assert.equal(m.share.amount, 1); // a position NFT
  }
});

test("lpMoveFromTx: swaps, failures and other programs are not LP moves", () => {
  const { event: e, tx } = fixtures[0];
  assert.equal(lpMoveFromTx({ ...tx, meta: { ...tx.meta, err: { InstructionError: 1 } } }, e.tx_from_address), null);
  const noProgram = { ...tx, meta: { ...tx.meta, innerInstructions: [] }, transaction: { message: { ...tx.transaction.message, instructions: [] } } };
  assert.equal(lpMoveFromTx(noProgram, e.tx_from_address), null);
  assert.equal(lpMoveFromTx(tx, "11111111111111111111111111111111"), null); // a wallet the tx didn't touch
});

test("lpMoveFromTx: a PumpSwap swap in the same pool is not an LP move", () => {
  const s = JSON.parse(readFileSync(new URL("./fixtures/lp-swap.json", import.meta.url), "utf8"));
  assert.equal(lpMoveFromTx(s.tx, s.tx_from_address), null);
});

test("lpMoveFromTx: a removal that leaves a lamport of SOL behind is not read as an add", () => {
  const { event: e, tx } = fixtures.find((f) => f.event.kind === "remove" && f.event.dex === "pumpswap")!;
  const WSOL_ = "So11111111111111111111111111111111111111112";
  // The signer gets the base token and gives up LP tokens; its SOL moves by 1 lamport (the SOL went to another account).
  const lamport = { ...tx, meta: { ...tx.meta, postBalances: tx.meta.postBalances.map((b: number, i: number) => (i === 0 ? tx.meta.preBalances[0] - tx.meta.fee - 1 : b)), postTokenBalances: tx.meta.postTokenBalances.filter((b: any) => !(b.owner === e.tx_from_address && b.mint === WSOL_)), preTokenBalances: tx.meta.preTokenBalances.filter((b: any) => !(b.owner === e.tx_from_address && b.mint === WSOL_)) } };
  assert.equal(lpMoveFromTx(lamport, e.tx_from_address), null);
});

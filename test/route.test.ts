import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoute, walletPath } from "../web/src/lib/route.ts";

const W = "FYJhrFW4mBnMk8BcrpsR8sgXhDcFV2wtWoyENcZBjVq8";

test("parseRoute: landing page, wallet pages and unknown paths", () => {
  assert.deepEqual(parseRoute("/"), { page: "landing" });
  assert.deepEqual(parseRoute(walletPath(W)), { page: "wallet", address: W });
  assert.deepEqual(parseRoute(walletPath(W) + "/"), { page: "wallet", address: W });
  for (const path of ["/w", "/w/", "/about", `/w/${W}/extra`]) assert.deepEqual(parseRoute(path), { page: "landing" });
});

test("parseRoute: a bad address goes to the landing page with the address kept", () => {
  assert.deepEqual(parseRoute("/w/abc"), { page: "landing", badAddress: "abc" });
  assert.deepEqual(parseRoute(walletPath(W.replace("F", "0"))), { page: "landing", badAddress: W.replace("F", "0") }); // 0 isn't base58
  assert.deepEqual(parseRoute("/w/%E0%A4%A"), { page: "landing", badAddress: "%E0%A4%A" }); // malformed escape must not throw
});

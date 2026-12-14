# 012 — Read the real token-account deposit

- **Status:** done
- **Owner:** agent
- **Why:** the record code assumed opening a token account always locks 2,039,280 lamports. On 14 Dec 2026 a real harvest locked 754,475. The difference was counted as SOL traded, so "Add a past swap" rejected the swap ("Not a single-token swap for this wallet"), and SOL amounts could be off by about 0.0013 SOL whenever a swap opened or closed an account.
- **Result:** the deposit comes from the transaction itself, so it stays right if Solana changes the amount again.
- **Not affected:** records made by Harvest for token → token swaps, because the app passes both tokens. Their SOL change isn't used.
- **Out of scope:** swaps where someone else pays the deposit ("gasless"). The wallet's SOL doesn't change there, so the deposit would still be added wrongly, as before.

## Phase 1 — fix
- [x] Add a test from two real transactions: the $WIF buy (SOL in, account opened) and the $WIF → PENGU harvest (token → token, account opened). It must fail on the old code.
- [x] `balanceDeltas`: use each opened or closed account's own SOL balance, minus the wrapped amount for WSOL accounts.
- **Done when:** `npm test` and the typecheck pass, and known past swaps give the same records as before.

## Phase 2 — deploy
- [x] Deploy to production and look up both signatures on the live site.
- **Done when:** the live `/api/fill` returns a record for both without being given the tokens.

## Log
- 2026-12-15: found while checking the demo recording. Approved by the user, including the deploy.
- 2026-12-15: done. The new test failed on the old code (0.001215195 instead of 0.0025 SOL) and passes now; 22 tests pass. On the live site both signatures return the onchain amounts, and four earlier swaps give unchanged records.

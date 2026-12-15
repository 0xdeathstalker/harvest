# Plans

Every large change gets a plan here before code is written. That covers new features, bug fixes on money paths or across several files, migrations and dependency changes. The rules are in `CLAUDE.md` under "Planning".

**Naming:** `NNN-short-kebab-name.md`, numbered in order. Never renumber.

**Status values:**
- `draft`: written, not yet agreed
- `approved`: the user agreed to it
- `in-progress`
- `done`
- `dropped`: keep the file and add one line saying why

## Roadmap (deadline 15 Dec 2026, 23:59 UTC)

| # | Plan | Status | Target day |
|---|---|---|---|
| 001 | [Loser and twin discovery](001-loser-and-twin-discovery.md) | done | 13 Dec |
| 002 | [Swap and signing](002-swap-and-signing.md) | in-progress | 14 Dec |
| 003 | [Harvest record (CSV)](003-harvest-record.md) | done | 14 Dec |
| 004 | [Polish and submission](004-polish-and-submission.md) | draft | 15 Dec |
| 005 | [Design](005-design.md) | done | 14 Dec |
| 006 | [Testing and verification](006-testing-and-verification.md) | draft | ongoing; gate on 15 Dec |
| 007 | [Loss from the held balance](007-loss-from-held-balance.md) | done | 14 Dec |
| 008 | [Wrapped SOL and realised PnL](008-wrapped-sol-and-realised-pnl.md) | in-progress | 14 Dec |
| 009 | [URLs and the Back button](009-urls-and-back-button.md) | done | 14 Dec |
| 010 | [Deploy on Vercel](010-deploy-on-vercel.md) | done | 14 Dec |
| 012 | [Real token-account deposits](012-real-account-deposits.md) | done | 15 Dec |
| 013 | [Amounts in the user's currency](013-user-currency.md) | done | gap 1 |
| 014 | [Price every swap in the wallet's history](014-price-every-swap.md) | done | gap 2 |
| 015 | [Tax-year gains report](015-tax-year-gains-report.md) | in-progress | gap 3 |
| 016 | [Other chains](016-other-chains.md) | in-progress | gap 4 |
| 017 | [Liquidity-pool moves](017-lp-moves.md) | done | gap 5 |
| 018 | [Harvesting on EVM chains](018-harvest-on-evm.md) | draft | 016 phase 4 |

### Gaps against the target description (plans 013–017)

Target: "Price every swap and LP move at its exact timestamp in the user's currency, across Solana and other chains, and produce a gains report ready for filing."

| Gap | Today | Plan | Builds on |
|---|---|---|---|
| User's currency | USD only | 013 | nothing; display layer plus `buildRecord` |
| Every swap priced | Only harvested or hand-added swaps | 014 | `fillFromTx`, `priceAt`, CoinGecko wallet trades |
| Filing-ready report | Average buy price, harvests only | 015 | 013, 014 |
| Other chains | Solana only | 016 | the same CoinGecko wallet endpoints with EVM networks |
| LP moves | Not handled | 017 | 014, 015; CoinGecko covers only two Solana DEXes |

**Order:** 013, 014, 015, then 016 phases 1–2 (read-only, can run alongside 015), then 017. Plan 008 phase 3 (native SOL as a position) should land before 014, since the history and report must count native SOL.

**Suggested order:**
1. 006 phases 1–2 (scripts, about 1h)
2. 003 (record and CSV)
3. 005 (design)
4. 006 phase 4 (real wallet test on the final UI)
5. 004 (deploy and submit)
6. 006 phase 5 (gate)

**Cut order if time runs short:**
1. 004's Wrapped card
2. 002 phase 4 (multiple losers in one session)
3. 003's per-row CoinGecko execution price, falling back to the Jupiter fill price, labelled as such

## Template

```markdown
# NNN — Title

- **Status:** draft
- **Owner:** agent / user
- **Why:** one or two lines on the problem or goal.
- **Out of scope:** what this plan deliberately doesn't do.

## Phases

### Phase 1 — name
- [ ] subtask (file or area it touches)
- [ ] ...
- **Done when:** a check that can be run and observed.

### Phase 2 — ...

## Risks / open questions
- ...

## Log
- YYYY-MM-DD: what changed and what was verified (command output, test results).
```

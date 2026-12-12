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
| 003 | [Harvest record (CSV)](003-harvest-record.md) | draft | 14 Dec |
| 004 | [Polish and submission](004-polish-and-submission.md) | draft | 15 Dec |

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

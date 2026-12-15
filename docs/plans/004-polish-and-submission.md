# 004 — Polish and submission

- **Status:** draft
- **Why:** judges score design, the demo and the README as much as the code. Submission is pass/fail on its checklist.
- **Deadline:** submit before **15 Dec 2026, 23:59 UTC**. Aim for 18:00 UTC to leave buffer.
- **Out of scope:** new features after 15 Dec, 12:00 UTC (feature freeze).

## Phases

### Phase 1 — UI polish (15 Dec morning). Most design work lives in plan 005; this phase is final touches only.
- [ ] Clear 3-step layout:
  1. wallet
  2. losers and twins
  3. quote, sign and record
- [ ] Loading, empty and error states for every API call.
- [ ] Mobile-width check, keyboard focus, labels on all inputs (accessibility basics).
- [ ] Attribution and "not tax advice" visible on every screen that shows data.
- **Done when:** a fresh run on a new wallet works without reading any docs.

### Phase 2 — Wrapped card (stretch, cut first). Uses the design tokens from plan 005.
- [ ] A shareable "2026 Harvest" image card: loss realised, tax saved estimate, twin kept. Make it with canvas or SVG; no new dependency.
- **Done when:** a PNG downloads, and every number on it comes from the session.

### Phase 3 — Deploy (moved to [plan 010](010-deploy-on-vercel.md))
- [x] Choose a host for the Node server, one that keeps the key server-side. Confirm the choice with the user first, since it's outward-facing.
- [x] Set `COINGECKO_API_KEY` as a host secret. Confirm the key isn't in the deployed bundle or logs.
- **Done when:** the live URL runs the full flow end to end.

### Phase 4 — Submission package
- [ ] README:
  - setup steps
  - "How Coingecko API is used"
  - "How Solana is used" (updated with the swap)
  - 2–4 screenshots or GIFs
  - live link
- [x] Demo video, 3 minutes or less: https://youtu.be/RO2pel5xmGg (unlisted, 2:42; made under plan 011). Script:
  1. the problem (15 seconds)
  2. paste wallet, see the harvestable loss
  3. twin with correlation
  4. quote with guardrails
  5. sign
  6. confirmed transaction and CSV
  7. why CoinGecko is core
  - Upload unlisted to YouTube or Loom, viewable by link.
- [ ] Make the repo public: `gh repo edit 0xdeathstalker/harvest --visibility public`. Confirm with the user first.
- [ ] Secret scan of the full git history: `git log -p | grep -n "CG-"` must be empty.
- [ ] Submit on Superteam Earn, Trading track:
  - project name
  - repo
  - live link
  - video
  - how the CoinGecko API is used
  - how Solana is used
  - X handles
  - The user submits; the agent prepares the text.
- **Done when:** the submission is confirmed on Superteam Earn before the deadline.

## Risks / open questions
- **Hosting:** platform choice, and cold starts slowing the demo.
- **Video timing:** recording takes longer than expected. Write the script on 14 Dec.

## Log
- 2026-12-13: plan drafted.
- 2026-12-15: demo video published unlisted at https://youtu.be/RO2pel5xmGg. YouTube's oEmbed returns 200 without signing in. Linked from the README.

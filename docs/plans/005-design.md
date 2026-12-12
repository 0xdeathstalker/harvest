# 005 — Design

- **Status:** draft. **Decisions pending from the user:** the visual direction (light/calm or dark/trading), and its order relative to the real-wallet test.
- **Owner:** agent
- **Why:**
  - "Design and demo" is one of the five judging criteria.
  - The 3-minute video shows the page the whole time.
  - Today's page is plain, unstyled HTML.
- **Out of scope:**
  - frameworks, component libraries, CSS libraries: stay with plain HTML, CSS and JS
  - a logo or brand system beyond a wordmark
  - multi-page routing

## Phases

### Phase 1 — Direction (needs a user decision)
- [ ] Pick one:
  - (a) light, calm, receipt-like: recommended for a tax and money tool
  - (b) dark trading-terminal style
- [ ] Define tokens as CSS custom properties: colours (surface, text, muted, loss red, gain green, warn amber), type scale, spacing, radius. One `:root` block.
- [ ] Use tabular numerals for all figures (`font-variant-numeric: tabular-nums`).
- **Done when:** the tokens are in `public/index.html` and the user has approved the direction.

### Phase 2 — Layout and key screens
- [ ] Three-step structure, with a visible step indicator: **1 Wallet → 2 Losses & twins → 3 Harvest**.
- [ ] **Wallet summary card:**
  - harvestable loss (large, red)
  - estimated tax saved, with the rate input inline
  - positions found
  - realised PnL
- [ ] **Loser cards** replace the table. Each card shows:
  - token, value, unrealised loss, average buy price
  - "Find twin" button
  - twin list with a correlation bar and plain words: ≥0.8 "moves very closely", 0.6–0.8 "moves closely", below 0.6 "loosely related"
  - each twin's liquidity (traders in 24h)
- [ ] **Harvest drawer/panel:**
  - size presets
  - quote card
  - guardrail badges (OK / WARN / BLOCK, with reasons)
  - safety chips (mint, freeze, honeypot, GT score)
  - sign button with a state label
- [ ] **Success state:** "Harvested" with the transaction link, the record row (plan 003) and Download CSV.
- **Done when:** the full flow on the test wallet looks finished at 1280px and 390px widths.

### Phase 3 — States
- [ ] Loading skeletons for losers, twins and quote.
- [ ] Empty states:
  - no losers ("No losing positions found. Nothing to harvest.")
  - no twin (show the API's reason)
  - no route
- [ ] Error states for every fetch, with a retry button.
- [ ] Wallet states:
  - Phantom not installed
  - not connected (read-only mode note)
  - connected to a different wallet than the one analysed
  - user rejected the signature
  - transaction failed
  - confirmation timeout
- **Done when:** each state can be triggered and screenshotted.

### Phase 4 — Accessibility and motion basics
- [ ] Labels on every input, visible keyboard focus, logical tab order, `aria-live` on status areas.
- [ ] Contrast at WCAG AA for text and badges. Don't signal by colour alone: badges also carry text.
- [ ] Motion limited to subtle transitions (150–200ms ease-out), disabled under `prefers-reduced-motion`.
- **Done when:** the whole flow works by keyboard only, and a contrast check passes.

### Phase 5 — Screenshot set
- [ ] Capture the summary, a loser with twins, the quote with guardrails, success, and one blocked quote. These go in the README (2–4 required) and the demo.
- **Done when:** the images are in `docs/screenshots/` and linked from the README.

## Risks / open questions
- **Time:** this competes with plan 003. If 15 Dec runs short, ship phases 1–3 and cut the motion polish.
- **Cards vs table for wallets with 15+ losers:** cards get long. Sort by loss and show the top 5 with a "show all" link.

## Log
- 2026-12-13: plan drafted; direction pending the user's decision.

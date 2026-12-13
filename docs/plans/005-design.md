# 005 — Design (React + Vite + Tailwind + shadcn/ui)

- **Status:** done
- **Owner:** agent
- **Why:**
  - "Design and demo" is a judging criterion, and the 3-minute video shows the page throughout.
  - The user wants an extremely polished, serious financial-product UI, not a playful one.
  - User decision (13 Dec): React + Vite + Tailwind CSS, with **shadcn/ui for every UI element** using the user's preset `b27GcrRo`.
- **Out of scope:**
  - changes to the server's logic or money maths
  - routing or multiple pages
  - component libraries beyond shadcn/ui and what's listed below
  - illustrations, mascots, emoji, confetti

## Stack

All versions checked with `npm view` on 13 Dec.

| Package | Version | Role |
|---|---|---|
| react, react-dom | 19.3 | UI |
| vite, @vitejs/plugin-react | 8.4 / 6.3 | dev server with HMR, production build to `web/dist` |
| tailwindcss, @tailwindcss/vite | 4.3 | styling; theme tokens set in CSS with `@theme` |
| shadcn (CLI) | 4.24 | `init --template vite --preset b27GcrRo`. The preset sets theme, fonts, radius and component base. Components are copied into `web/src/components/ui`, added with `npx shadcn@latest add <name>` |
| @solana/web3.js | **1.98.0 (pinned)** | `VersionedTransaction.deserialize`, already proven in plan 002. 3.x is a different API; not worth the risk now |
| @solana/wallet-adapter-react, -wallets | 0.15.x | multi-wallet connect (Phantom, Solflare, Backpack) via hooks only. The wallet picker is built from a shadcn Dialog, not `-react-ui`, so every element is shadcn. Replaces the hand-written `window.phantom` code |
| font: Inter (self-hosted woff2) or Geist | — | tabular figures (`font-feature-settings: "tnum"`) |

**Effects of this change**
- The CDN import is removed: `@solana/web3.js` gets bundled from npm. This closes the CDN risk logged in plan 002.
- Dev-only dependencies grow (Vite, React, Tailwind). The server keeps zero runtime dependencies.
- **Dev:** run Vite on 5173, proxying `/api` to the Node server on 3000.
- **Production:** `vite build` produces static files, and the Node server serves `web/dist`. It stays one process and one deploy; the CoinGecko key stays on the server.

## Design direction

The preset `b27GcrRo` decides the base theme (colours, fonts, radius). The rules below apply on top of it and never override its tokens without the user's approval.

"Private-bank statement, not a trading game."

- **Restraint:** neutral greys with one accent colour, and red or green only for amounts. No gradients, glows or neon.
- **Typography:**
  - Inter or Geist
  - big tabular figures for money
  - small caps or muted labels
  - a strict type scale: 12 / 14 / 16 / 20 / 28 / 40
- **Structure:**
  - generous spacing on an 8px grid
  - 1px hairline borders, a 10–12px radius
  - one shadow level, used only for the drawer
- **Motion:** 150–200ms ease-out for state changes only, switched off under `prefers-reduced-motion`.
- **Trust cues:** guardrail badges with text (not colour alone), "estimate" labels beside modelled numbers, and data-source footnotes.
- **Reference feel:** Linear, Mercury, Stripe dashboard.

## Phases

### Phase 0 — Mockups (done, approved 13 Dec)
- [x] Read the preset: ran `shadcn init --preset b27GcrRo --template vite` in a throwaway folder outside the repo. Result: style `base-rhea`, Base UI, neutral, Inter, radius 0.625rem, lucide icons, light and dark tokens.
- [x] Static mockups in `mockups/` (local only: gitignored at the user's request, the reference for phases 2–4): 9 screens plus an index, light and dark, desktop and 390px, using the preset tokens and live 13 Dec figures. See `mockups/README.md`.
- [x] Checked by rendering every screen in headless Chrome; fixed hero figure wrapping, drawer under the mock bar, and mobile overflow.
- **Done when:** the user approves the mockups or asks for changes. No React code is written before that.

### Phase 1 — Scaffold and port without design changes (about 2h)
- [x] Install the shadcn/ui agent skill: `npx skills add shadcn/ui` (user-requested; skip if already installed).
- [x] Scaffold `web/`: `npx shadcn@latest init --preset b27GcrRo --template vite` (gives Vite + React + TypeScript + Tailwind v4 + the preset).
  - **Vite only (user, 13 Dec).** The pasted command said `--template next`; the user confirmed Vite. Never use Next.js.
- [x] Proxy `/api` to the Node server. Add the scripts: `dev:web`, `build`, and `start` serving `web/dist`.
- [x] Add the shadcn components needed: button, card, input, label, table, badge, dialog, sheet, drawer, toggle-group, skeleton, alert, tooltip, separator, progress, sonner (toasts), collapsible, checkbox.
- [x] Set up the wallet adapter provider and connect button.
- [x] Port the logic from `public/index.html` into components:
  - `WalletBar`
  - `Summary`
  - `LoserList` (with twins)
  - `HarvestPanel` (quote, guardrails, sign, status)
  - `HarvestLog` (records, CSV, import)
- [x] Move `public/csv.js` to `web/src/csv.ts`. Its tests import from the new path.
- [x] Delete `public/index.html` once the port works.
- **Done when:**
  - every flow from the old page works in the new one against the test wallet: losers, twins, quote, swap-tx built, import by signature, CSV download
  - `npm test` and the typecheck are green
  - `vite build` succeeds

### Phase 2 — Design system on the preset (about 45m)
- [x] Review the preset's tokens. Add only what's missing: `loss`, `gain` and `warn` colours and tabular figures, as extra CSS variables beside the preset's.
- [x] Small composites built only from shadcn parts: `Stat` (Card + label + figure), `VerdictBadge` (Badge variants for ok, warn, block), `CorrelationBar` (Progress + text).
- **Done when:** the components render together on a scratch page and the user approves the look.

### Phase 3 — Screens (about 3h)
- [x] **Header:** wordmark, network label "Solana mainnet", wallet button.
- [x] **Hero summary:**
  - harvestable loss (large)
  - estimated tax saved with an inline rate input
  - positions found
  - realised PnL
- [x] **Loser list:** sorted by loss, top 5 plus "show all". Each row expands to show its twins, with:
  - a correlation bar and plain words ("moves very closely")
  - days of data
  - trader count
- [x] **Harvest drawer** (right side on desktop, bottom sheet on mobile):
  - size control
  - quote breakdown
  - guardrail badges and reasons
  - safety chips
  - a primary sign button with a state label
- [x] **Success:** a "Harvested" card with the Solscan link and the new record. The log updates.
- [x] **Harvest log:** table, total, CSV download, import by signature.
- **Done when:** the full flow looks finished at 1440px and 390px widths.

### Phase 4 — States and accessibility (about 1.5h)
- [x] Loading skeletons. Empty states: no losers, no twin, no route.
- [x] Error states with retry.
- [x] Wallet states:
  - not installed
  - analysed address differs from the connected wallet
  - user rejected
  - transaction failed
  - confirmation timeout
- [x] Keyboard path through the whole flow, visible focus, `aria-live` status, AA contrast, reduced motion.
- **Done when:** each state can be triggered and looks intentional.

### Phase 5 — Screenshots (about 30m)
- [x] Capture: summary, twins, quote with guardrails, a blocked quote, log (success moved to plan 006 phase 4: it needs a real signed swap). Put them in `docs/screenshots/` and link them from the README.

## Risks
- **Time** (about 8h total): if 14 Dec runs late, ship phases 1–3 and trim phase 4 to the main states.
- **Preset with Vite:** verified 13 Dec in a throwaway folder: `--template vite` with the preset works. The first attempt failed on a network reset during npm install; re-running `init --preset b27GcrRo` inside the folder completed it.
- **Loss figures disagree (found 13 Dec, needs its own plan):** CoinGecko PnL's `unrealized_pnl` for Pnut is −$4,722.98, but balance × (price − avg buy) is about −$1,366. The current quote card scales the first; the CSV record uses the second. The mockups show the record's method (−$344.40 for 25%). Investigate before phase 3.
- **Wallet adapter bundle size and polyfills:** wallet-adapter can need `buffer`. If it breaks the Vite build, fall back to Phantom only via `window.phantom` (the code we already have).
- **Porting regressions on the money path:** phase 1 changes no design and retests every flow before any styling.

## Log
- 2026-12-13: plan drafted (plain HTML/CSS).
- 2026-12-13: rewritten for React + Vite + Tailwind at the user's request; package versions checked.
- 2026-12-13: shadcn/ui for every element with preset b27GcrRo (user). Checked: shadcn CLI 4.24.1 supports `--template vite` and `--preset`.
- 2026-12-13: phase 0 mockups built in `mockups/` (9 screens + index, light/dark, mobile). Template fixed to Vite only. Logged the unrealised-loss mismatch.
- 2026-12-13: mockups approved, dark mode default. `mockups/` removed from git tracking and ignored (user).
- 2026-12-13: phases 1–3 implemented in `web/`.
  - Changes from the plan:
    - Scaffolded in a temp folder and moved in, because the CLI refuses to init beside the root package.json.
    - `@solana/web3.js` pinned to **1.99.0** (wallet-adapter-react 0.15.40 needs ^1.99.0).
    - No `-wallets` package: Wallet Standard detection covers Phantom, Solflare and Backpack.
    - Toasts use the Base UI `toast` component, per the shadcn skill.
    - Status colours added as Badge/Alert variants.
    - The quote's realised PnL estimate now uses the record's method: amount × (price − avg buy).
  - Verified by driving the built app in headless Chrome over CDP against live APIs, on the test wallet:
    - landing, analyse, overview, Pnut twins, quote at 25% (ok) and 100% (warn: impact 3.66%), add a past swap by signature (record row and total)
    - at 1440px and 390px, console clean
  - `npm test` 15 pass, typecheck (server + web) clean, `vite build` ok (932 kB JS, mostly web3.js).
  - Not yet verified: signing with a real wallet (plan 006 phase 4).
- 2026-12-13: fonts switched to Geist (sans) and Geist Mono (mono) at the user's request: `@fontsource-variable/inter` replaced by `@fontsource-variable/geist` and `@fontsource-variable/geist-mono`.
- 2026-12-13: the loss-figure mismatch above is resolved by plan 007: every loss figure is now balance × (price − average buy).
- 2026-12-13: phase 4 done. Checked in headless Chrome on the built app:
  - Keyboard only (Tab, Enter, Space, arrows, Escape), from wallet input to sign button: every step reachable, every focused element has a visible ring, focus stays in the drawer and returns to its trigger on Escape.
  - States triggered with a fake injected wallet and stubbed API responses (nothing signed or broadcast): wallet not installed, analysis error, no losers, twin error, no twin, no route, swap build failure, rejected, failed onchain, confirmation timeout, wrong wallet.
  - AA contrast computed for 22 text/background pairs per theme: lowest 5.23 dark, 4.59 light (light `warn`, `gain`, `destructive` and `muted-foreground` darkened to pass).
  - Reduced motion: drawer animation drops to 0.01 ms.
  - Fixed on the way: the drawer's "Connect a wallet to sign" was a dead end and now opens the wallet picker; the green verdict claimed "no mint or freeze authority" when CoinGecko reported "unknown"; errors after sending said "Not sent" and offered to sign again; one failed status check aborted confirmation; the sign error was hidden below the fold; white scrollbars in dark mode.
  - Not covered: the success state, which needs a real signed swap (plan 006 phase 4).
  - **Found, needs its own plan (money path):** harvesting SOL fails when the holding is wrapped SOL. CoinGecko reports the WSOL balance (20,564 in the test wallet), but the Jupiter build spends native SOL (1,032), so its simulation fails with "custom program error: 0x1". It fails before the wallet is asked to sign.
- 2026-12-13: phase 5 done. Seven screenshots in `docs/screenshots/`, taken from the built app with live data, linked from the README. The success screenshot is deliberately missing rather than faked; take it during plan 006 phase 4. Plan done.

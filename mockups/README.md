# Harvest mockups (plan 005, phase 0)

Static, clickable mockups of every screen, for approval before the React build. They are not shipped.

**How to view:** open `mockups/index.html` in a browser. The striped bar at the top switches light and dark mode and links back to all screens.

| # | Screen | What it shows |
|---|---|---|
| 01 | Connect | Landing: paste an address or connect a wallet |
| 02 | Overview | Summary figures and positions at a loss |
| 03 | Twins | A loser expanded with its correlated twins |
| 04 | Harvest quote | Drawer: size, quote, guardrails, twin safety, sign |
| 05 | Blocked quote | Guardrails refusing a 40% price-impact swap |
| 06 | Signing | Approve in wallet, confirming, harvested |
| 07 | Harvest log | Records, CSV download, add a past swap |
| 08 | States | Loading, empty, warning, error and wallet states |
| 09 | Mobile | Key screens at 390px; the drawer becomes a bottom sheet |

**Theme:** tokens copied from the shadcn preset `b27GcrRo` (style `base-rhea`, base colour neutral, Inter, radius 0.625rem, lucide icons). Added for amounts and verdicts only: `--loss`, `--gain` and `--warn`. Class names imitate the shadcn components the app will use: Button, Card, Badge, Table, Sheet, ToggleGroup, Alert, Progress, Skeleton, Checkbox, Sonner.

**Figures:** taken from a live run on 13 Dec 2026 against test wallet `5g1mPDQMYUc7ic4DwaSGHkvgdykbFZsjiswR8eKfdn8E` (CoinGecko balances and PnL, twins, Jupiter quotes). The harvest in screens 06–07 was not executed: its amounts come from the 25% Pnut quote and are labelled as illustrative.

**Regenerate:** edit `generate.mjs`, then run `node mockups/generate.mjs mockups`.

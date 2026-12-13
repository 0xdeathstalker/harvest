# 009 — Real URLs and a working Back button

- **Status:** done
- **Owner:** agent
- **Why:** the whole app lives at `/`. Which screen you see is React state in `web/src/App.tsx` (`load` and `trade`), and nothing is written to the browser history. As a result:
  - Back leaves the site instead of returning to the previous screen, and on phones it doesn't close the harvest drawer.
  - Refreshing a pasted wallet's page drops you back on the landing page.
  - A wallet's page can't be bookmarked or shared, which matters for judges and the demo.
  - Returning to the landing page with a wallet connected is a dead end: there's no button to analyse that wallet.
- **Principle:** the URL decides which wallet you're looking at. Connecting a wallet only decides whether you can sign.
- **Size:** large under CLAUDE.md (new behaviour, several files, touches the signing drawer). About 150 lines in 6 web files, no server change, about 2.5 hours.
- **Out of scope:**
  - A router library. There are two routes and one drawer, so the browser's History API is enough.
  - Saving harvest records across a refresh. The existing warning about records that haven't been downloaded stays.
  - Putting the filter, tax rate or open table row in the URL.

## Behaviour

| Place | URL | Back does |
|---|---|---|
| Landing | `/` | leaves the site |
| Wallet | `/w/<address>` | returns to the landing page or the previous wallet |
| Harvest drawer | same URL, its own history entry | closes the drawer |
| Drawer while a swap is being signed or confirmed | same | nothing: the drawer stays open |
| Bad address, e.g. `/w/abc` | unchanged | landing page with the address filled in and the "doesn't look like a Solana address" message |

## Phases

### Phase 1 — wallet pages (about 1h)
- [x] `web/src/lib/route.ts` (new): pure `parseRoute(pathname)`, plus a small `useRoute()` hook and `navigate(path, { replace, state })` over the History API.
- [x] `App.tsx`: derive the wallet from the URL and load when it changes. "Analyse", "Analyse another wallet" and the logo navigate instead of setting state.
- [x] Ignore responses for a wallet that's no longer on screen. Today a slow response can overwrite a newer one; Back would make that common.
- [x] Keep loaded wallets in memory, so Back and Forward are instant and don't spend CoinGecko calls again. Drop a wallet's entry after a harvest, so its balances reload.
- [x] Connecting from the landing page opens `/w/<address>` as a new entry. A wallet reconnected automatically on page load replaces the entry instead, so Back can't bounce between the two pages.
- [x] `app-header.tsx`: the logo becomes a real link to `/`, so it can be opened in a new tab.
- [x] `document.title` names the current page. On navigation, focus moves to the page heading for keyboard and screen reader users.
- [x] `test/route.test.ts`, added to `npm test`: landing, valid address, bad address, trailing slash, unknown path.
- **Done when:**
  - `npm test` and `npm run typecheck` pass
  - in the browser: landing → wallet A → wallet B, then Back twice and Forward twice show the right wallet each time, with no new `/api/losers` calls
  - refreshing `/w/<address>` reloads the same wallet, on both the dev server and the built app

### Phase 2 — the harvest drawer (about 1h)
- [x] Opening the drawer adds a history entry holding the token sold and the chosen twin. Back, Escape and the close button all remove it.
- [x] Forward or a refresh reopens the drawer with a fresh quote, using the token's freshly loaded balance. If the token is no longer a loss, show the wallet page.
- [x] `harvest-sheet.tsx` reports when a swap is in progress. Until it finishes, Back is undone and closing the tab asks for confirmation. Today only records that haven't been downloaded trigger that warning, so a tab can be closed mid-swap without one.
- [x] "Analyse connected wallet" inside the drawer replaces the drawer's entry, so Back doesn't reopen it for the wrong wallet.
- [x] `harvest-log.tsx`: show and export only the current wallet's records, and track downloads per record. Today one list is shared by every wallet viewed in the tab, and downloading it clears the warning for all of them.
- **Done when:**
  - in the browser at 1440px and 390px: Back closes the drawer and stays on the wallet page
  - with the fake test wallet from plan 005: Back during "Confirming" leaves the drawer open, and the swap is only sent once
  - records added under wallet A don't appear under wallet B, and are still there after returning to A

### Phase 3 — making it visible (about 30m)
- [x] Landing page with a wallet connected: the main button reads "Analyse 3W1o…Wde1" instead of only offering the wallet menu.
- [x] Wallet page: a "Change wallet" link above the heading, for people who don't use Back.
- [x] Rerun the plan 005 keyboard walkthrough on the new flow.
- [x] Update the `web/src/` part of the layout section in CLAUDE.md, and link a live example wallet from the README.
- **Done when:** every screen can be reached and left by keyboard, by on-screen controls and by the browser's own buttons.

## Risks / open questions
- **Deadline.** Submissions close on 15 Dec, 23:59 UTC, with a feature freeze at 12:00 UTC that day. If time runs short, ship phase 1 alone: it fixes most of the confusion. Phase 2's in-progress guard must ship together with the drawer's history entry, never after it.
- **Signing safety.** Phase 2 changes when the signing drawer can close. It doesn't change how a swap is built, signed or sent.
- **Wallet address in the URL.** It will appear in browser history and in links people share. Addresses are public, and the app already sends them to its own server.
- **Hosting.** The Node server and Vite both serve the app for `/w/<address>` already (checked 2026-12-13), so a Node host needs no extra setup.

## Log
- 2026-12-13: drafted after the user reported that Back does nothing useful. Read through `App.tsx`, `loser-table.tsx`, `harvest-sheet.tsx`, `harvest-log.tsx` and the server's static handler. No code changed.
- 2026-12-13: approved by the user, all three phases, one commit per phase.
- 2026-12-13: phase 1 done. `npm test` 21 pass, typecheck and build clean. Headless Chrome on the built app:
  - landing → A → landing → B, Back three times and Forward three times: right page each time, 2 `/api/losers` calls in total, scroll position restored
  - refresh keeps the wallet; switching wallets before the first has loaded shows the right one; bad address and load error with Retry behave as planned
  - with a fake wallet, on both the built app and the Vite dev server: connecting opens its page, Back isn't bounced forward, and a remembered wallet opens on load without adding a history entry
  - "Analyse" always loads fresh figures; only Back and Forward reuse loaded ones. After a harvest the balances refresh in the background instead of the page going back to a loading state.
- 2026-12-13: phase 2 done. `npm test` 21 pass, typecheck and build clean. Headless Chrome on the built app:
  - at 1440px and 390px: Back, Escape and X close the drawer and stay on the wallet page with the twins still open; Forward and refresh reopen it with a fresh quote; a double click on X goes back only once; a token that's no longer a loss shows the wallet page
  - fake wallet, stubbed confirmation, nothing sent: Back during "Confirming" (once, twice) leaves the drawer open; leaving the site asks first; one signature request in total; Back works again once finished, and balances refresh after the drawer closes
  - records stay with their wallet, each CSV holds one wallet, and the unsaved-records warning stays until every wallet's log is downloaded
  - Added beyond the plan: reloading mid-swap in spite of the warning opens the wallet page, not the drawer, so a live Sign button can't invite a second swap.
  - Known limit: a long-press Back that jumps several pages during a swap is undone too, but closing the drawer afterwards returns to the page jumped to, not the wallet page.
- 2026-12-13: phase 3 done. `npm test` 21 pass, typecheck and build clean. Headless Chrome on the built app:
  - keyboard only: address → wallet page → Change wallet → landing, then Find twin → Harvest into → sign button. Focus is visible at each stop, lands on the page heading after navigation, and returns to the "Harvest into" button when the drawer closes.
  - with the fake wallet connected, the landing page offers "Analyse FYJh…jVq8"; no horizontal overflow at 390px
  - swap guard from phase 2 rerun on the final build, all passing; the README example wallet loads (39 losing positions)
  - Not tested: a real wallet extension (plan 006 phase 4).

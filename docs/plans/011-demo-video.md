# 011 — Demo video with voice-over

- **Status:** in-progress
- **Owner:** agent (recording, voice-over, editing) and user (Inworld key, voice choice, signing clip, upload)
- **Why:** the submission needs a demo video of 3 minutes or less that anyone with the link can watch. Deadline: 15 Dec 2026, 23:59 UTC.
- **Reference:** [Introducing Tell](https://www.youtube.com/watch?v=3YKFh1UX_PM), 2:16. Title card → problem → idea → framed "Live demo" with zooms → verdicts explained → CoinGecko endpoints → Solana steps → end card with the link. We follow that structure, not its design or wording.
- **Result:** `video/harvest-demo.mp4`, 1920×1080, 60 fps, H.264 and AAC, 2:19, plus a captions file (`.srt`).
- **Out of scope:** background music (licensing), animation libraries, paid editing tools.

## Inputs

| Input | From | Status |
|---|---|---|
| `INWORLD_API_KEY` in the local `.env` | user | needed |
| Voice: pick one of three samples | user | needed, after the key |
| Approval of the script below | user | needed |
| Scene 8: real signing clip, or the card version | user | decision needed |
| Screen recordings of the live app | agent | headless Chrome |
| Title, idea, CoinGecko and end cards | agent | built in HTML with the app's colours and Geist font |
| ffmpeg | this computer | installed (9.0.1) |
| Upload to YouTube (unlisted) and the link | user | at the end |

## Script

Voice-over only; about 320 words. Figures spoken aloud are checked against the recording before the audio is made, and reworded if they've changed.

| # | On screen | Voice-over |
|---|---|---|
| 1 | Logo, "Realise the loss. Keep the exposure." | This is Harvest, a year-end tax-loss harvester for Solana wallets. |
| 2 | Card: gains on one side, losing tokens on the other, "18 days left" | If you trade on Solana, you may have gains this year, and a few tokens that are down. In many countries, selling those before the tax year ends can offset your gains. But selling also means giving up your position. |
| 3 | Card: losing token → one swap → twin | Harvest solves that with a twin: a similar token whose price has moved with yours. One swap turns the paper loss into a real one, and keeps you in a similar position. |
| 4 | Live demo: paste a public wallet, summary and loss table | Here's the live app. Paste any Solana wallet; you don't need to connect. This is a public, high-volume wallet. Harvest compares each token's price with its average buy price from CoinGecko, and shows every position that's losing. Set your tax rate to see an estimate of the tax saved. It's an estimate, not tax advice. |
| 5 | Live demo: Find twin on PENGU, zoom on the correlation | Let's take Pudgy Penguins. Harvest looks through its CoinGecko categories, and ranks the candidates on up to thirty days of price history. The closest match is MEW, short for cat in a dog's world, with a correlation of about zero point nine. |
| 6 | Live demo: quote drawer, zoom on "All checks passed" | Before you sign, you see the whole Jupiter quote: what you sell, what you receive, the price impact, and safety checks on the new token. |
| 7 | Live demo: Fartcoin into GOAT, zoom on "Blocked" | If a swap looks too risky, Harvest blocks it. This one would lose about nine percent to price impact. |
| 8 | User's recording: twin, quote, Phantom approval, "Harvested" | Now a real one: a four-cent test from my own wallet. Same steps: find the twin, check the quote. Phantom shows exactly what will change, and I approve it. Seconds later, it's confirmed on Solana. Harvest never holds my keys. |
| 9 | User's recording: the new row in the harvest log | The swap is recorded from the confirmed transaction: the amounts, the CoinGecko prices at the time, the cost, and the realised loss. |
| 9b | Live demo: add a past swap by signature, Download CSV | You can add past swaps too, by their signature. This one was made outside Harvest, at a loss of a dollar thirty-five. Download it all as a CSV. |
| 10 | Card: CoinGecko endpoints and what each one does | CoinGecko's API drives every step: wallet balances and average buy prices, categories, pools, price history, and token safety. |
| 11 | End card: logo, live link, "Data by Coingecko API", "Estimate, not tax advice" | Harvest. Realise the loss, keep the exposure. Try it with the link on screen. |

Scene 8 first used a card explaining the signing steps; the real swap replaced it.

**On-screen labels:** "Live demo · public wallet" on scenes 4–7 and 9, "Past swap" on scene 9, "Estimate, not tax advice" wherever a tax figure shows.

## Phases

### Phase 1 — voice
- [x] **User:** create an Inworld account, then a Standard API key under Manage → API Keys. Save it in `.env` as `INWORLD_API_KEY`. No `VITE_` prefix, not in Vercel, never in chat.
- [x] `video/` (new, gitignored and in `.vercelignore`): build files, audio and output.
- [x] Generate the opening lines in five voices (Dennis, Mark, Alex, Ashley, Sarah) with `inworld-tts-2`. **User** picks one: Ashley.
- [x] Generate one audio file per scene with word timings, so the picture follows the voice. Listen for wrong names: Solana, Pengu, MEW, Jupiter, CoinGecko.
- **Done when:** every scene has audio in the chosen voice, the total is under 2:40, and the key doesn't appear in any file outside `.env`.

### Phase 2 — picture
- [x] Record scenes 4–7 and 9 on the live site with a visible cursor and smooth zooms. Real data only; loading waits are cut, and no number is edited.
- [x] Build the cards for scenes 1, 2, 3, 8B, 10 and 11.
- [x] Scene 8: lower the minimum position to $0.10 and deploy it, the user buys 0.0025 SOL of $WIF, and once it shows as a loss, records the harvest with Windows' screen recorder (Win+Shift+R). Never show a seed phrase or the wallet's settings.
- **Done when:** every clip matches its line, and each spoken figure is readable on screen.

### Phase 3 — edit and deliver
- [x] Join clips, voice and captions with ffmpeg; even out the loudness.
- [x] Check: length, resolution, audio sync at each scene change, readable text, no key, email or other private data in any frame.
- [ ] **User** watches it and asks for changes.
- [ ] **User** uploads it to YouTube as unlisted. Check the link opens without signing in, then add it to the README and plan 004.
- **Done when:** the link plays in a private browser window and the video is under 3 minutes.

## Risks / open questions
- **Scene 8A depends on the market.** $WIF has to fall below the buy price, and CoinGecko has to record a purchase of about $0.14. Build the full video with 8B first, then swap in 8A if it works out.
- **A figure may change between recording and voice-over.** Record first, then make the audio for scenes 5 and 7.
- **Inworld's free allowance** covers up to 70 minutes of speech, far more than this needs. Its terms for using free-tier audio in a competition video haven't been checked; the user should confirm them when signing up.

## Log
- 2026-12-15: drafted. Checked: ffmpeg is installed, the Inworld API takes up to 2,000 characters per request and returns word timings, and the reference video's structure (from its preview frames; its audio and captions weren't available).
- 2026-12-15: approved with the card for scene 8 (8B) first. The user leans towards showing a real swap, so 8A stays a likely replacement.
- 2026-12-15: first cut rendered (card version, voice Dennis): 1:56, 1920×1080, 30 fps, −16 LUFS. Recorded from the live app in one take; spoken figures match the screen (r = 0.893, price impact 11.06%). Inworld's transcription of the finished audio matches the script. The key isn't in any file outside `.env`. Scene 5 reworded: the MEW match uses 27 days, and "Pengu" was misheard. Rebuild with `node video/build.mjs`; change the voice with `node --env-file=.env video/tts.mjs all <voice>` first.
- 2026-12-15: final cut: 2:19, 60 fps, −16 LUFS, voice Ashley, with the user's real harvest of 0.327173 $WIF into 11.567132 PENGU (signature 55H3oSAf…9nmwBz). App footage re-recorded after the $0.10 change. Cut from the recording: waits, Phantom's address list and home screen, the Save window, the username. Checking this swap led to plan 012. Left: the user's review and the upload.

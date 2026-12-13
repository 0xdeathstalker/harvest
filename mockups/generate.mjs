// Generates the static mockup HTML in this folder: node mockups/generate.mjs mockups Figures are from the live API run on 13 Dec 2026.
import { writeFileSync } from "node:fs";
const OUT = process.argv[2];
const I = (n, cls = "") => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;

const page = (file, title, body) => writeFileSync(`${OUT}/${file}`, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="styles.css">
</head>
<body>
${body}
<script src="mock.js"></script>
</body>
</html>
`);

const header = (connected = true) => `<header class="app"><div class="container">
  <div class="brand"><span class="logo">${I("sprout")}</span>Harvest</div>
  <span class="badge badge-secondary hide-sm"><span class="dot gain"></span>Solana mainnet</span>
  <span class="sp"></span>
  <button class="btn btn-ghost btn-sm" aria-label="Toggle theme">${I("moon")}</button>
  ${connected
    ? `<button class="btn btn-outline btn-sm"><span class="avatar sm">P</span><span class="mono">5g1m…fn8E</span>${I("chevron-down")}</button>`
    : `<button class="btn btn-primary btn-sm">${I("wallet")}Connect wallet</button>`}
</div></header>`;

const footer = `<footer class="app"><div class="container foot">
  <span>Estimate, not tax advice. Check your jurisdiction.</span>
  <span>Data by <a href="https://www.coingecko.com/en/api">Coingecko API</a></span>
  <span>Swaps routed by Jupiter and signed only in your wallet</span>
</div></footer>`;

const steps = (cur) => {
  const s = ["Wallet", "Losses and twins", "Harvest"];
  return `<div class="steps">${s.map((l, i) => `${i ? '<span class="line"></span>' : ""}<span class="st ${i < cur ? "done" : i === cur ? "cur" : ""}"><span class="n">${i < cur ? I("check") : i + 1}</span><span class="lbl">${l}</span></span>`).join("")}</div>`;
};

const stats = `<div class="grid4">
  <div class="card card-c stat hero"><div class="k">Harvestable loss</div><div class="v loss">−$1,548,312.44</div><div class="s">Unrealised, across 14 positions · per CoinGecko PnL</div></div>
  <div class="card card-c stat"><div class="k">Estimated tax saved</div><div class="v">$464,493.73</div>
    <div class="s row" style="gap:6px">At <span class="input-group" style="width:64px"><input class="input num" value="30" aria-label="Tax rate" style="height:26px;padding-right:22px"><span class="suffix">%</span></span> tax rate</div><div class="s">Estimate, not tax advice</div></div>
  <div class="card card-c stat"><div class="k">Realised PnL (all-time)</div><div class="v gain">+$14,852,756.12</div><div class="s">Per CoinGecko PnL</div></div>
  <div class="card card-c stat"><div class="k">${I("calendar")}Tax year closes</div><div class="v">18 days</div><div class="s">31 Dec 2026</div></div>
</div>`;

const losers = [
  ["SOL", "Wrapped SOL", "21,364.14", "$1,231,002.72", "$65.30", "$57.62", "−11.76%", "−$1,340,544.06"],
  ["cbBTC", "Coinbase Wrapped BTC", "1.1564", "$55,362.44", "$50,889.47", "$47,874.35", "−5.92%", "−$190,856.24"],
  ["Pnut", "Peanut the Squirrel", "381,274.59", "$8,623.93", "$0.026203", "$0.022619", "−13.68%", "−$4,722.98"],
  ["SPX", "SPX6900 (Wormhole)", "171,527.56", "$40,908.50", "$0.258084", "$0.238495", "−7.59%", "−$3,515.64"],
  ["arc", "AI Rig Complex", "1,217,599.40", "$31,873.20", "$0.027247", "$0.026177", "−3.93%", "−$2,555.00"],
  ["DOOD", "Doodles", "9,034,179.49", "$9,956.34", "$0.001199", "$0.001102", "−8.09%", "−$1,385.95"],
];

const twinPanel = `<tr class="open"><td colspan="6" style="padding:0 16px 16px">
  <div class="card" style="background:var(--background)">
    <div class="card-h between"><div><h3>Twins for Pnut</h3><div class="card-d">Tokens in the same CoinGecko categories whose daily returns moved with Pnut over the last 30 days.</div></div>
      <div class="row"><span class="badge">Memorial Themed</span><span class="badge">Zoo-Themed</span></div></div>
    <div class="card-c grid2">
      <div class="card card-c stack" style="gap:14px">
        <div class="between"><div class="token"><span class="avatar">MD</span><div><div class="n">Moo Deng</div><div class="s">MOODENG</div></div></div><span class="badge badge-ok">${I("shield")}Safety checks pass</span></div>
        <div><div class="between sm"><span>Moves very closely</span><span class="num muted">r = 0.815</span></div><div class="progress" style="margin-top:6px"><i style="width:81.5%"></i></div></div>
        <div class="between xs muted"><span>30 days of data</span><span>100 traders in 24h</span></div>
        <a class="btn btn-primary" href="04-quote.html">Harvest into MOODENG ${I("arrow-right")}</a>
      </div>
      <div class="card card-c stack" style="gap:14px">
        <div class="between"><div class="token"><span class="avatar">HA</span><div><div class="n">harambe-2</div><div class="s">CoinGecko id</div></div></div><span class="badge">Not yet checked</span></div>
        <div><div class="between sm"><span>Moves closely</span><span class="num muted">r = 0.756</span></div><div class="progress" style="margin-top:6px"><i style="width:75.6%"></i></div></div>
        <div class="between xs muted"><span>30 days of data</span><span>65 traders in 24h</span></div>
        <button class="btn btn-outline">Harvest into harambe-2 ${I("arrow-right")}</button>
      </div>
    </div>
    <div class="card-f foot"><span>${I("info")} Correlation is an estimate from 30 daily returns on each token's most-traded pool. Past co-movement does not guarantee future co-movement.</span><span>Data by Coingecko API</span></div>
  </div>
</td></tr>`;

const loserTable = (openPnut) => `<div class="card">
  <div class="card-h between"><div><h2>Positions at a loss</h2><div class="card-d">Sorted by unrealised loss. Stablecoins and positions under $1 are excluded.</div></div>
    <div class="input-group hide-sm" style="width:220px"><input class="input" placeholder="Filter tokens" style="padding-left:32px"><span style="position:absolute;left:10px;top:9px" class="muted">${I("search")}</span></div></div>
  <div style="overflow:auto;margin-top:12px"><table class="table">
    <thead><tr><th>Token</th><th class="r hide-sm">Balance</th><th class="r">Value</th><th class="r hide-md">Avg buy → now</th><th class="r">Unrealised</th><th></th></tr></thead>
    <tbody>${losers.map(([sym, name, bal, val, avg, now, pct, loss]) => `
      <tr class="${openPnut && sym === "Pnut" ? "open" : ""}">
        <td><div class="token"><span class="avatar">${sym.slice(0, 2).toUpperCase()}</span><div><div class="n">${sym}</div><div class="s">${name}</div></div></div></td>
        <td class="r num hide-sm">${bal}</td>
        <td class="r num">${val}</td>
        <td class="r num hide-md muted">${avg} → ${now} <span class="loss">${pct}</span></td>
        <td class="r num loss" style="font-weight:500">${loss}</td>
        <td class="r">${openPnut && sym === "Pnut" ? `<button class="btn btn-secondary btn-sm">Hide twins ${I("chevron-up")}</button>` : `<button class="btn btn-ghost btn-sm">Find twin ${I("chevron-down")}</button>`}</td>
      </tr>${openPnut && sym === "Pnut" ? twinPanel : ""}`).join("")}
    </tbody></table></div>
  <div class="card-f between"><span class="xs muted">Showing 6 of 14 · Data by Coingecko API</span><button class="btn btn-ghost btn-sm">Show all 14 ${I("chevron-down")}</button></div>
</div>`;

const overviewTop = `<div class="between" style="flex-wrap:wrap">
  <div><div class="row muted sm">Wallet <span class="mono">5g1mPDQMYUc7ic4DwaSGHkvgdykbFZsjiswR8eKfdn8E</span>${I("copy")}</div><h1 style="margin-top:4px">Your 2026 harvest</h1></div>
  ${steps(1)}
</div>`;

const overview = (openPnut) => `${header()}<main><div class="container stack">${overviewTop}${stats}${loserTable(openPnut)}</div></main>${footer}`;

// 01 Connect
page("01-connect.html", "01 · Connect", `${header(false)}
<main><div class="container" style="max-width:720px;padding-top:48px">
  <div class="stack" style="gap:28px;text-align:center;align-items:center">
    <span class="badge">${I("calendar")}Tax year 2026 closes in 18 days</span>
    <h1 class="display">Harvest your Solana losses before 31 December.</h1>
    <p class="muted" style="font-size:16px;max-width:560px">Find positions sitting at a loss, sell them into a closely correlated token so you keep your exposure, and download a record for your tax return.</p>
    <div class="card card-c stack" style="width:100%;gap:14px;text-align:left">
      <label class="label" for="w">Wallet address</label>
      <div class="row"><input id="w" class="input mono" placeholder="Paste a Solana address" value=""><a class="btn btn-primary" href="02-overview.html">Analyse</a></div>
      <div class="row muted xs" style="gap:12px"><span class="sep" style="flex:1"></span>or<span class="sep" style="flex:1"></span></div>
      <button class="btn btn-outline btn-lg btn-block">${I("wallet")}Connect wallet</button>
      <p class="xs muted row">${I("shield")}Analysing is read-only. Nothing is signed until you approve a swap in your wallet.</p>
    </div>
    <div class="grid3" style="text-align:left;width:100%">
      <div class="card card-c"><div class="steps"><span class="st done"><span class="n">1</span></span></div><h3 style="margin-top:12px">Find losses</h3><p class="sm muted">Unrealised PnL per token from CoinGecko wallet data.</p></div>
      <div class="card card-c"><div class="steps"><span class="st done"><span class="n">2</span></span></div><h3 style="margin-top:12px">Pick a twin</h3><p class="sm muted">Similar tokens ranked by 30-day return correlation.</p></div>
      <div class="card card-c"><div class="steps"><span class="st done"><span class="n">3</span></span></div><h3 style="margin-top:12px">Harvest and record</h3><p class="sm muted">One Jupiter swap signed in your wallet, then a CSV record.</p></div>
    </div>
  </div>
</div></main>${footer}`);

page("02-overview.html", "02 · Overview", overview(false));
page("03-twins.html", "03 · Twins", overview(true));

const sheet = ({ title, sub, pct, sellAmt, sellSym, sellUsd, buyAmt, buySym, buyUsd, verdict, details, safety, extra, signDisabled }) => `
<div class="overlay"></div>
<aside class="sheet" role="dialog" aria-label="${title}">
  <div class="sheet-h between"><div><h2>${title}</h2><div class="card-d">${sub}</div></div><button class="btn btn-ghost btn-sm" aria-label="Close">${I("x")}</button></div>
  <div class="sheet-b">
    <div class="between"><span class="label">Amount to sell</span><div class="toggle">${[25, 50, 100].map((p) => `<button class="${p === pct ? "on" : ""}">${p}%</button>`).join("")}</div></div>
    <div>
      <div class="swap-box"><div class="between xs muted"><span>You sell</span><span>${sellUsd}</span></div><div class="between" style="margin-top:4px"><span class="amt">${sellAmt}</span><span class="row" style="font-weight:500"><span class="avatar sm">${sellSym.slice(0, 2).toUpperCase()}</span>${sellSym}</span></div></div>
      <div class="swap-arrow">${I("arrow-down")}</div>
      <div class="swap-box"><div class="between xs muted"><span>You receive (quote)</span><span>${buyUsd}</span></div><div class="between" style="margin-top:4px"><span class="amt">${buyAmt}</span><span class="row" style="font-weight:500"><span class="avatar sm">${buySym.slice(0, 2).toUpperCase()}</span>${buySym}</span></div></div>
    </div>
    ${verdict}
    <dl class="kv">${details}</dl>
    <div class="sep"></div>
    <div><div class="label" style="margin-bottom:8px">Twin safety <span class="muted xs" style="font-weight:400">· CoinGecko token info</span></div><div class="row" style="flex-wrap:wrap">${safety}</div></div>
    ${extra ?? ""}
  </div>
  <div class="sheet-f">
    <button class="btn btn-primary btn-lg btn-block" ${signDisabled ? "disabled" : ""}>${I("wallet")}Sign in Phantom</button>
    <p class="xs muted" style="text-align:center">Phantom shows the exact transaction before you approve. Harvest never holds your keys.</p>
  </div>
</aside>`;

// 04 Quote OK
page("04-quote.html", "04 · Harvest quote", overview(true) + sheet({
  title: "Harvest Pnut into MOODENG", sub: "Twin: Moo Deng · r = 0.815 over 30 days", pct: 25,
  sellAmt: "95,318.65", sellSym: "Pnut", sellUsd: "≈ $2,153.24", buyAmt: "85,071.09", buySym: "MOODENG", buyUsd: "≈ $2,141.54",
  verdict: `<div class="alert alert-ok">${I("circle-check")}<span class="t">All checks passed</span><span class="d">Price impact is under 2%, you receive within 3% of CoinGecko market value, and the twin has no mint or freeze authority.</span></div>`,
  details: `<dt>Loss realised (estimate)</dt><dd class="loss">−$344.40</dd>
    <dt>Cost basis used</dt><dd>$0.026203 avg buy · CoinGecko</dd>
    <dt>Price impact</dt><dd>1.14%</dd>
    <dt>Minimum received</dt><dd>84,220.38 MOODENG</dd>
    <dt>Slippage tolerance</dt><dd>1.00%</dd>
    <dt>Route</dt><dd>Raydium → Raydium</dd>`,
  safety: `<span class="badge badge-ok">${I("check")}No mint authority</span><span class="badge badge-ok">${I("check")}No freeze authority</span><span class="badge">Honeypot: unknown</span><span class="badge">GT score 51</span>`,
  extra: `<p class="xs muted">Estimate, not tax advice. The final record uses the amounts actually swapped onchain.</p>`,
}));

// 05 Quote blocked
page("05-quote-blocked.html", "05 · Blocked quote", overview(false) + sheet({
  title: "Harvest SPX into STNK", sub: "Twin: stonks-4 · r = 0.632 over 30 days", pct: 100,
  sellAmt: "171,527.56", sellSym: "SPX", sellUsd: "≈ $40,898.75", buyAmt: "13,530.75", buySym: "STNK", buyUsd: "≈ $24,512.74",
  verdict: `<div class="alert alert-block">${I("ban")}<span class="t">Blocked: this swap loses too much value</span><ul><li>Price impact 40.41% is above 5%</li><li>You receive 40.06% less than CoinGecko market value</li></ul><span class="d">Try a smaller size or a different twin. STNK's top pool had 77 traders in the last 24h.</span></div>`,
  details: `<dt>Price impact</dt><dd class="loss">40.41%</dd>
    <dt>Value vs market</dt><dd class="loss">−40.06%</dd>
    <dt>Slippage tolerance</dt><dd>1.00%</dd>
    <dt>Route</dt><dd>Raydium → Whirlpool → Whirlpool → BisonFi → Raydium CP</dd>`,
  safety: `<span class="badge badge-ok">${I("check")}No mint authority</span><span class="badge badge-ok">${I("check")}No freeze authority</span><span class="badge">Honeypot: unknown</span><span class="badge">GT score 70</span>`,
  extra: `<label class="check"><span class="box"></span><span>I understand the risks above and want to sign anyway.</span></label>`,
  signDisabled: true,
}));

// 06 Signing states
const stateCard = (badge, icon, title, text, body) => `<div class="card"><div class="card-h"><span class="badge badge-secondary">${badge}</span></div>
  <div class="card-c stack" style="gap:14px;align-items:center;text-align:center;padding-top:28px">${icon}<h2>${title}</h2><p class="sm muted">${text}</p>${body}</div></div>`;
page("06-signing.html", "06 · Signing and confirmation", `${header()}<main><div class="container stack">
  <div class="between"><div><h1>Signing and confirmation</h1><p class="muted">The three states inside the harvest drawer after "Sign in Phantom".</p></div>${steps(2)}</div>
  <div class="grid3">
    ${stateCard("Step 1", `<span class="muted" style="width:40px;height:40px;display:grid;place-items:center"><svg class="i spin" style="width:28px;height:28px"><use href="#i-loader"/></svg></span>`, "Approve in your wallet", "Phantom shows the exact transaction and its simulated result. Nothing is sent until you approve.", `<button class="btn btn-outline btn-sm">Cancel</button>`)}
    ${stateCard("Step 2", `<span class="muted" style="width:40px;height:40px;display:grid;place-items:center"><svg class="i spin" style="width:28px;height:28px"><use href="#i-loader"/></svg></span>`, "Confirming on Solana", "Usually a few seconds.", `<div class="stack" style="gap:8px;width:100%;text-align:left">
      <div class="between sm"><span class="row">${I("check", "gain")}Sent</span><span class="muted xs">0s</span></div>
      <div class="between sm"><span class="row">${I("check", "gain")}Processed</span><span class="muted xs">1s</span></div>
      <div class="between sm muted"><span class="row">${I("loader", "spin")}Confirmed</span><span class="xs">…</span></div>
      <a class="sm row" href="#">View on Solscan ${I("external")}</a></div>`)}
    ${stateCard("Done", `<span class="gain" style="display:grid;place-items:center"><svg class="i" style="width:40px;height:40px"><use href="#i-circle-check"/></svg></span>`, "Harvested", "Sold 95,318.65 Pnut for 85,071.09 MOODENG. Your record uses the amounts confirmed onchain.", `<div class="stack" style="gap:8px;width:100%">
      <div class="between sm"><span class="muted">Loss realised (estimate)</span><span class="num loss" style="font-weight:600">−$344.40</span></div>
      <a class="btn btn-primary btn-block" href="07-log.html">${I("file")}View record</a>
      <div class="grid2" style="gap:8px"><a class="btn btn-outline btn-sm" href="#">Solscan ${I("external")}</a><button class="btn btn-ghost btn-sm">Harvest another</button></div></div>`)}
  </div>
  <p class="xs muted">Swap amounts in these states come from the 13 Dec quote, shown for layout. In the app they come from the confirmed transaction.</p>
</div></main>${footer}`);

// 07 Harvest log
page("07-log.html", "07 · Harvest log", `${header()}<main><div class="container stack">
  <div class="between"><div><h1>Harvest log</h1><p class="muted">Every harvest from this session, priced with CoinGecko in the minute before the swap.</p></div>
    <div class="row"><button class="btn btn-outline">${I("plus")}Add past swap</button><button class="btn btn-primary">${I("download")}Download CSV</button></div></div>
  <div class="grid3">
    <div class="card card-c stat"><div class="k">Realised this session</div><div class="v loss">−$344.40</div><div class="s">Estimate, not tax advice</div></div>
    <div class="card card-c stat"><div class="k">Harvests</div><div class="v">1</div><div class="s">Not yet downloaded</div></div>
    <div class="card card-c stat"><div class="k">Exposure kept</div><div class="v">85,071 MOODENG</div><div class="s">≈ $2,141.54 at quote</div></div>
  </div>
  <div class="card"><div style="overflow:auto"><table class="table">
    <thead><tr><th>Date (UTC)</th><th>Sold</th><th>Received</th><th class="r">Proceeds</th><th class="r">Cost basis</th><th class="r">Realised</th><th></th></tr></thead>
    <tbody><tr>
      <td class="num">2026-12-13 14:02</td>
      <td><div class="token"><span class="avatar sm">PN</span><span class="num">95,318.65 Pnut</span></div></td>
      <td><div class="token"><span class="avatar sm">MO</span><span class="num">85,071.09 MOODENG</span></div></td>
      <td class="r num">$2,153.24</td><td class="r num">$2,497.64</td><td class="r num loss" style="font-weight:500">−$344.40</td>
      <td class="r"><a class="btn btn-ghost btn-sm" href="#">${I("external")}</a></td></tr></tbody></table></div>
    <div class="card-f foot"><span>Illustrative row built from the 13 Dec quote. Real rows come from confirmed transactions.</span><span>Cost basis = CoinGecko average buy price</span><span>Data by Coingecko API</span></div></div>
  <div class="grid2">
    <div class="card"><div class="card-h"><h2>Add a past swap</h2><div class="card-d">Paste a transaction signature from this wallet to add its record.</div></div>
      <div class="card-c row"><input class="input mono" placeholder="Transaction signature"><button class="btn btn-secondary">Add</button></div></div>
    <div class="card"><div class="card-h"><h2>CSV preview</h2><div class="card-d">harvest-5g1m-2026-12-13.csv</div></div>
      <div class="card-c"><pre class="mono muted" style="white-space:pre-wrap;line-height:1.6;font-size:11px"># Estimate, not tax advice. Check your jurisdiction.
# Data by Coingecko API
# Wallet: 5g1mPDQMYUc7ic4DwaSGHkvgdykbFZsjiswR8eKfdn8E
"date_utc","signature","wallet","sold_symbol","sold_amount", …
"2026-12-13T14:02:00.000Z","…","5g1m…","Pnut",95318.65, …</pre></div></div>
  </div>
</div></main>${footer}`);

// 08 States
const sCard = (title, inner) => `<div class="stack" style="gap:8px"><div class="xs muted" style="font-weight:500;text-transform:uppercase;letter-spacing:.04em">${title}</div>${inner}</div>`;
page("08-states.html", "08 · States", `${header()}<main><div class="container stack">
  <div><h1>States</h1><p class="muted">Loading, empty, warning and error states. Each uses the same components as the main screens.</p></div>
  <div class="grid2">
    ${sCard("Loading wallet", `<div class="card card-c stack" style="gap:12px"><div class="grid2"><div class="sk" style="height:72px"></div><div class="sk" style="height:72px"></div></div>${[1, 2, 3].map(() => `<div class="row" style="gap:12px"><div class="sk" style="width:32px;height:32px;border-radius:50%"></div><div class="sk" style="height:14px;flex:1"></div><div class="sk" style="height:14px;width:80px"></div></div>`).join("")}<p class="xs muted row">${I("loader", "spin")}Reading balances and PnL from CoinGecko…</p></div>`)}
    ${sCard("No losses", `<div class="card card-c stack" style="align-items:center;text-align:center;gap:10px;padding:36px"><span class="gain">${I("circle-check")}</span><h2>Nothing to harvest</h2><p class="sm muted">No position in this wallet is below its average buy price. Stablecoins and positions under $1 are not counted.</p><a class="btn btn-outline btn-sm" href="01-connect.html">Analyse another wallet</a></div>`)}
    ${sCard("Quote with a warning (Pnut 100%)", `<div class="card card-c stack" style="gap:12px"><div class="alert alert-warn">${I("alert")}<span class="t">Check before signing</span><span class="d">Price impact 2.66% is above 2%. Selling 381,274.59 Pnut routes through 4 pools. 50% would cost less.</span></div><button class="btn btn-primary btn-block">${I("wallet")}Sign in Phantom</button></div>`)}
    ${sCard("No twin found", `<div class="card card-c stack" style="gap:10px"><div class="alert">${I("info")}<span class="t">No twin passed the checks for TTWO</span><span class="d">Candidates need at least 14 days of overlapping prices and 50 traders in 24h on their top pool.</span></div><button class="btn btn-outline btn-sm" style="align-self:flex-start">Sell to USDC instead</button></div>`)}
    ${sCard("Wrong wallet connected", `<div class="card card-c"><div class="alert alert-warn">${I("wallet")}<span class="t">Connected wallet differs from the analysed one</span><span class="d">You are viewing 5g1m…fn8E but connected 9xQe…T4pA. Only the analysed wallet can sign its harvests.</span></div><div class="row" style="margin-top:12px"><button class="btn btn-primary btn-sm">Analyse connected wallet</button><button class="btn btn-ghost btn-sm">Switch wallet</button></div></div>`)}
    ${sCard("No wallet installed", `<div class="card card-c stack" style="gap:10px"><h3>Connect a wallet</h3>${["Phantom", "Solflare", "Backpack"].map((w) => `<div class="between card" style="padding:10px 12px"><span class="row"><span class="avatar sm">${w[0]}</span>${w}</span><span class="xs muted">Not detected</span></div>`).join("")}<p class="xs muted">Install a Solana wallet to sign harvests. You can still analyse any address read-only.</p></div>`)}
    ${sCard("Request failed", `<div class="card card-c"><div class="alert alert-block">${I("alert")}<span class="t">Could not load twins</span><span class="d">CoinGecko rate limit reached. Retrying usually works within a minute.</span></div><button class="btn btn-outline btn-sm" style="margin-top:12px">${I("refresh")}Retry</button></div>`)}
    ${sCard("Signature rejected or timed out (toasts)", `<div class="stack" style="gap:10px"><div class="card" style="padding:12px 14px;box-shadow:0 8px 24px oklch(0 0 0 / .08)"><div class="row sm" style="font-weight:500">${I("x")}You rejected the request in Phantom</div><div class="xs muted" style="margin-left:24px">Nothing was sent. You can sign again.</div></div><div class="card" style="padding:12px 14px;box-shadow:0 8px 24px oklch(0 0 0 / .08)"><div class="row sm" style="font-weight:500">${I("alert")}Not confirmed after 90s</div><div class="xs muted" style="margin-left:24px">It may still land. Check Solscan, or add it later by signature.</div></div></div>`)}
  </div>
</div></main>${footer}`);

// 09 Mobile
page("09-mobile.html", "09 · Mobile (390px)", `<main><div class="container stack" style="max-width:1300px">
  <div><h1>Mobile, 390 × 844</h1><p class="muted">Same screens at phone width. The harvest drawer becomes a bottom sheet.</p></div>
  <div class="row" style="gap:24px;align-items:flex-start;flex-wrap:wrap">
    ${["01-connect", "02-overview", "04-quote", "06-signing"].map((f) => `<figure class="stack" style="gap:8px"><iframe src="${f}.html?embed=1" title="${f}" style="width:390px;height:844px;border:1px solid var(--border);border-radius:24px;background:var(--background)"></iframe><figcaption class="xs muted">${f}</figcaption></figure>`).join("")}
  </div>
</div></main>`);

// Index
const screens = [
  ["01-connect", "Connect", "Landing: paste an address or connect a wallet."],
  ["02-overview", "Overview", "Summary figures and positions at a loss."],
  ["03-twins", "Twins", "A loser expanded with its correlated twins."],
  ["04-quote", "Harvest quote", "Drawer: size, quote, guardrails, safety, sign."],
  ["05-quote-blocked", "Blocked quote", "Guardrails refuse a 40% price-impact swap."],
  ["06-signing", "Signing", "Approve, confirming, harvested."],
  ["07-log", "Harvest log", "Records, CSV download, add a past swap."],
  ["08-states", "States", "Loading, empty, warning, error, wallet states."],
  ["09-mobile", "Mobile", "Key screens at 390px."],
];
page("index.html", "Harvest mockups", `<main><div class="container stack">
  <div><h1>Harvest mockups</h1><p class="muted">Plan 005 · shadcn preset b27GcrRo (base-rhea, neutral, Inter). Use the bar above to switch light and dark.</p></div>
  <div class="grid3">${screens.map(([f, t, d], i) => `<a class="card card-c" href="${f}.html" style="text-decoration:none"><div class="xs muted">${String(i + 1).padStart(2, "0")}</div><h2 style="margin-top:4px">${t}</h2><p class="sm muted">${d}</p></a>`).join("")}</div>
</div></main>`);
console.log("written", screens.length + 1, "pages");

import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { findLosers, findTwins } from "./harvest.ts";
import { quoteHarvest, buildSwapTx, amountFromPercent, PERCENTS, tokenMarket } from "./swap.ts";
import { txStatus, getTransaction } from "./solana.ts";
import { fillFromTx, priceAt, buildRecord, detectSwapMints } from "./record.ts";
import { EVM_ADDRESS, isEvm, minuteCandlesBefore, PLATFORM, tokenSymbols, walletPnl } from "./coingecko.ts";
import { currencies, usdRates, usdTo, RATE_SOURCE } from "./fx.ts";
import { decodeCursor, encodeCursor, historyPage, transfersBetween, lpMovesPage, type Leg } from "./history.ts";

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const COIN_ID = /^[a-z0-9-]{1,100}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
const MAX_BODY = 64 * 1024;

// Built web app (npm run build). Unknown paths fall back to index.html; the app has one page.
const DIST = resolve("web/dist");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

async function serveStatic(pathname: string, res: ServerResponse) {
  const file = resolve(DIST, "." + decodeURIComponent(pathname));
  const safe = file === DIST || file.startsWith(DIST + sep); // block ../ path traversal
  const isFile = safe && (await stat(file).catch(() => null))?.isFile();
  if (!isFile && extname(file)) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("Not found");
  }
  const target = isFile ? file : join(DIST, "index.html");
  const body = await readFile(target).catch(() => null);
  if (!body) {
    res.writeHead(503, { "content-type": "text/plain" });
    return res.end("Web app not built. Run: npm run build");
  }
  const immutable = target.includes(join(DIST, "assets")); // Vite hashes these file names
  res.writeHead(200, {
    "content-type": TYPES[extname(target)] ?? "application/octet-stream",
    "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("Request body too large");
  }
  return body;
}

// Every request, locally (server.ts) and on Vercel (api/index.ts, where the CDN serves the web app itself).
export async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const q = url.searchParams;
  // Balances, quotes and confirmations must be fresh, so nothing is cached unless `cdnSec` says so (Vercel's CDN only).
  const send = (status: number, body: unknown, cdnSec = 0) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...(cdnSec > 0 && { "vercel-cdn-cache-control": `max-age=${cdnSec}` }),
    });
    res.end(JSON.stringify(body));
  };

  try {
    if (url.pathname === "/api/losers") {
      const wallet = q.get("wallet") ?? "";
      if (!BASE58_ADDRESS.test(wallet) && !isEvm(wallet)) return send(400, { error: "Invalid address: give a Solana or EVM (0x…) address" });
      return send(200, { ...(await findLosers(wallet)), attribution: "Data by Coingecko API" });
    }

    // No params: every fiat currency with its live rate per USD. With currency and ts: the rate at that time.
    if (url.pathname === "/api/fx") {
      const list = await currencies();
      const currency = (q.get("currency") ?? "").toLowerCase();
      if (!currency) return send(200, { currencies: list, source: RATE_SOURCE, attribution: "Data by Coingecko API" }, 300);
      if (!list.some((c) => c.code === currency)) return send(400, { error: "Unsupported currency" });
      const ts = Number(q.get("ts"));
      if (!Number.isInteger(ts) || ts < 1_230_768_000 || ts > Date.now() / 1000 + 60) return send(400, { error: "Invalid ts (UTC seconds)" });
      const rate = await usdTo(currency, ts);
      if (!rate) return send(404, { error: "No rate within a day of that time" });
      return send(200, { ...rate, attribution: "Data by Coingecko API" });
    }

    // One step of a wallet's swap history for a tax year; follow `next` until it's null (plan 014).
    if (url.pathname === "/api/transfers") {
      const wallets = [...new Set((q.get("wallets") ?? "").split(",").filter(Boolean))];
      const year = Number(q.get("year"));
      if (wallets.length < 2 || wallets.length > 5 || !wallets.every((w) => BASE58_ADDRESS.test(w))) return send(400, { error: "Give 2 to 5 Solana addresses" });
      if (!Number.isInteger(year) || year < 2020 || year > new Date().getUTCFullYear()) return send(400, { error: "Invalid year" });
      return send(200, await transfersBetween(wallets, year));
    }

    if (url.pathname === "/api/lp-moves") {
      const wallet = q.get("wallet") ?? "";
      const year = Number(q.get("year"));
      if (!BASE58_ADDRESS.test(wallet)) return send(400, { error: "Invalid Solana address" });
      if (!Number.isInteger(year) || year < 2020 || year > new Date().getUTCFullYear()) return send(400, { error: "Invalid year" });
      const before = q.get("before") || undefined;
      if (before && !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(before)) return send(400, { error: "Invalid cursor" });
      const r = await lpMovesPage(wallet, year, before);
      const symbols = await tokenSymbols(r.moves.flatMap((m) => m.tokens.map((t) => t.mint)));
      const moves = r.moves.map((m) => ({ ...m, tokens: m.tokens.map((t) => ({ ...t, symbol: symbols.get(t.mint) ?? null })) }));
      return send(200, { ...r, moves, attribution: "Data by Coingecko API" });
    }

    if (url.pathname === "/api/history") {
      const wallet = q.get("wallet") ?? "";
      const year = Number(q.get("year"));
      const currency = (q.get("currency") || "usd").toLowerCase();
      const raw = q.get("cursor");
      if (!BASE58_ADDRESS.test(wallet) && !isEvm(wallet)) return send(400, { error: "Invalid address" });
      if (!Number.isInteger(year) || year < 2020 || year > new Date().getUTCFullYear()) return send(400, { error: "Invalid year" });
      if (currency !== "usd" && !(await currencies()).some((c) => c.code === currency)) return send(400, { error: "Unsupported currency" });
      const cursor = raw ? decodeCursor(raw) : null;
      if (raw && !cursor) return send(400, { error: "Invalid cursor" });
      const page = await historyPage(wallet, year, cursor);
      const [symbols, rates] = await Promise.all([
        // One network per page (plan 016), so one symbol lookup.
        tokenSymbols(page.swaps.flatMap((s) => [s.sold.mint, s.received.mint]), page.swaps[0]?.network ?? "solana"),
        usdRates(currency, page.swaps.map((s) => s.time)),
      ]);
      const side = (l: Leg) => ({ ...l, symbol: symbols.get(l.mint) ?? null });
      return send(200, {
        swaps: page.swaps.map((s) => {
          const r = rates.get(s.time);
          return { ...s, sold: side(s.sold), received: side(s.received), fx: r ? { rate: r.rate, timeUtc: r.timeUtc } : null };
        }),
        skipped: page.skipped,
        next: page.next ? encodeCursor(page.next) : null,
        reachedUtc: page.reachedUtc,
        note: page.note ?? null,
        currency,
        attribution: "Data by Coingecko API",
      });
    }

    if (url.pathname === "/api/twins") {
      const mint = q.get("mint") ?? "";
      const coinId = q.get("coinId") || null;
      const network = q.get("network") || "solana";
      if (!(network in PLATFORM)) return send(400, { error: "Unsupported network" });
      if (!(network === "solana" ? BASE58_ADDRESS.test(mint) : EVM_ADDRESS.test(mint))) return send(400, { error: "Invalid mint" });
      if (coinId && !COIN_ID.test(coinId)) return send(400, { error: "Invalid coin id" });
      // The same for every visitor, and built from prices already cached for an hour.
      return send(200, { ...(await findTwins({ mint, coinId, network })), attribution: "Data by Coingecko API" }, 3600);
    }

    if (url.pathname === "/api/quote") {
      const inputMint = q.get("inputMint") ?? "";
      const outputMint = q.get("outputMint") ?? "";
      if (!BASE58_ADDRESS.test(inputMint) || !BASE58_ADDRESS.test(outputMint)) return send(400, { error: "Invalid mint" });
      const balanceRaw = q.get("balanceRaw") ?? "";
      const percent = Number(q.get("percent"));
      if (!/^\d+$/.test(balanceRaw) || !(PERCENTS as readonly number[]).includes(percent)) return send(400, { error: "Invalid amount" });
      const amountRaw = amountFromPercent(balanceRaw, percent);
      if (amountRaw === "0") return send(400, { error: "Amount rounds to zero" });
      return send(200, { ...(await quoteHarvest(inputMint, outputMint, amountRaw)), attribution: "Data by Coingecko API" });
    }

    if (url.pathname === "/api/swap-tx" && req.method === "POST") {
      let body: any;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(400, { error: "Invalid JSON body" });
      }
      if (!BASE58_ADDRESS.test(body.userPublicKey ?? "")) return send(400, { error: "Invalid userPublicKey" });
      if (!body.quote?.inputMint) return send(400, { error: "Missing quote" });
      return send(200, await buildSwapTx(body.quote, body.userPublicKey));
    }

    if (url.pathname === "/api/tx-status") {
      const signature = q.get("signature") ?? "";
      if (!SIGNATURE.test(signature)) return send(400, { error: "Invalid signature" });
      return send(200, await txStatus(signature));
    }

    if (url.pathname === "/api/fill") {
      const signature = q.get("signature") ?? "";
      const wallet = q.get("wallet") ?? "";
      let inMint = q.get("inMint") ?? "";
      let outMint = q.get("outMint") ?? "";
      const currency = (q.get("currency") || "usd").toLowerCase();
      if (!SIGNATURE.test(signature)) return send(400, { error: "Invalid signature" });
      // inMint/outMint are optional: omitted = detect from the transaction (importing a past swap)
      if (![wallet, ...(inMint || outMint ? [inMint, outMint] : [])].every((a) => BASE58_ADDRESS.test(a))) return send(400, { error: "Invalid address" });
      if (currency !== "usd" && !(await currencies()).some((c) => c.code === currency)) return send(400, { error: "Unsupported currency" });
      const tx = await getTransaction(signature);
      if (!tx) return send(409, { error: "Transaction not found yet; retry shortly" });
      if (!inMint) {
        const detected = detectSwapMints(tx, wallet);
        if (!detected) return send(422, { error: "Not a single-token swap for this wallet" });
        ({ inMint, outMint } = detected);
      }
      let fill;
      try {
        fill = fillFromTx(tx, wallet, inMint, outMint);
      } catch (e) {
        return send(422, { error: (e as Error).message });
      }
      const [inM, outM, inCandles, outCandles, pnl, rate] = await Promise.all([
        tokenMarket(inMint), tokenMarket(outMint),
        minuteCandlesBefore(inMint, fill.blockTime), minuteCandlesBefore(outMint, fill.blockTime),
        walletPnl(wallet),
        usdTo(currency, fill.blockTime),
      ]);
      const avgBuy = pnl.find((t) => t.mint === inMint)?.avgBuyUsd ?? null;
      const record = buildRecord(
        signature, wallet, fill,
        { mint: inMint, symbol: inM.symbol, priceUsd: priceAt(inCandles, fill.blockTime) },
        { mint: outMint, symbol: outM.symbol, priceUsd: priceAt(outCandles, fill.blockTime) },
        avgBuy,
        { currency, rate: rate?.rate ?? null, timeUtc: rate?.timeUtc ?? null },
      );
      return send(200, { record, attribution: "Data by Coingecko API" });
    }

    if (url.pathname.startsWith("/api/")) return send(404, { error: "Not found" });
    return serveStatic(url.pathname, res);
  } catch (e) {
    console.error(e);
    send(502, { error: (e as Error).message });
  }
}

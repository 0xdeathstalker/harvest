import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { findLosers, findTwins } from "./harvest.ts";
import { quoteHarvest, buildSwapTx, amountFromPercent, PERCENTS } from "./swap.ts";
import { txStatus } from "./solana.ts";

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const COIN_ID = /^[a-z0-9-]{1,100}$/;
const MAX_BODY = 64 * 1024;

async function readBody(req: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("Request body too large");
  }
  return body;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const q = url.searchParams;
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  try {
    if (url.pathname === "/api/losers") {
      const wallet = q.get("wallet") ?? "";
      if (!BASE58_ADDRESS.test(wallet)) return send(400, { error: "Invalid Solana address" });
      return send(200, { ...(await findLosers(wallet)), attribution: "Data by Coingecko API" });
    }

    if (url.pathname === "/api/twins") {
      const mint = q.get("mint") ?? "";
      const coinId = q.get("coinId") || null;
      if (!BASE58_ADDRESS.test(mint)) return send(400, { error: "Invalid mint" });
      if (coinId && !COIN_ID.test(coinId)) return send(400, { error: "Invalid coin id" });
      return send(200, { ...(await findTwins({ mint, coinId })), attribution: "Data by Coingecko API" });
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
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return send(400, { error: "Invalid signature" });
      return send(200, await txStatus(signature));
    }

    if (url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(await readFile("public/index.html"));
    }
    send(404, { error: "Not found" });
  } catch (e) {
    console.error(e);
    send(502, { error: (e as Error).message });
  }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`Harvest on http://localhost:${port}`));

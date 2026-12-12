import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { findLosers, findTwins } from "./harvest.ts";

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const COIN_ID = /^[a-z0-9-]{1,100}$/;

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

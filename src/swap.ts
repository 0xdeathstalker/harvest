import { cgGet } from "./coingecko.ts";
import { WSOL } from "./record.ts";

const JUP = "https://lite-api.jup.ag/swap/v1";
export const SLIPPAGE_BPS = 100;

// Guardrail thresholds. Jupiter's priceImpactPct is a fraction (0.05 = 5%), verified 13 Dec.
export const BLOCK_IMPACT = 0.05;
export const WARN_IMPACT = 0.02;
export const WARN_VS_MARKET = 0.03; // receiving >3% less market value than you give up

export type Safety = { mintAuthority: string; freezeAuthority: string; honeypot: string; gtScore: number | null };
export type Check = { verdict: "ok" | "warn" | "block"; reasons: string[] };

// Pure: guardrail verdict for a swap into `out` token.
export function checkQuote(priceImpact: number, valueInUsd: number, valueOutUsd: number, outSafety: Safety): Check {
  const block: string[] = [];
  const warn: string[] = [];
  if (priceImpact > BLOCK_IMPACT) block.push(`Price impact ${(priceImpact * 100).toFixed(2)}% is above ${BLOCK_IMPACT * 100}%`);
  else if (priceImpact > WARN_IMPACT) warn.push(`Price impact ${(priceImpact * 100).toFixed(2)}% is above ${WARN_IMPACT * 100}%`);
  const vsMarket = valueInUsd > 0 ? 1 - valueOutUsd / valueInUsd : 0;
  if (vsMarket > WARN_VS_MARKET) warn.push(`You receive ${(vsMarket * 100).toFixed(2)}% less than CoinGecko market value`);
  if (outSafety.mintAuthority === "yes") block.push("Twin token's mint authority is active (supply can be inflated)");
  if (outSafety.freezeAuthority === "yes") block.push("Twin token's freeze authority is active (your tokens can be frozen)");
  if (outSafety.honeypot === "yes") block.push("Twin token is flagged as a honeypot");
  if (block.length) return { verdict: "block", reasons: [...block, ...warn] };
  if (warn.length) return { verdict: "warn", reasons: warn };
  return { verdict: "ok", reasons: [] };
}

export const PERCENTS = [25, 50, 100] as const;

// Pure: share of a raw (integer) token balance, in integer maths so no float rounding.
export function amountFromPercent(balanceRaw: string, percent: number): string {
  if (!/^\d+$/.test(balanceRaw)) throw new Error("balanceRaw must be an integer string");
  if (!(PERCENTS as readonly number[]).includes(percent)) throw new Error("percent must be 25, 50 or 100");
  return ((BigInt(balanceRaw) * BigInt(percent)) / 100n).toString();
}

async function tokenSafety(mint: string): Promise<Safety> {
  const a = (await cgGet(`/onchain/networks/solana/tokens/${mint}/info`, 3600)).data?.attributes ?? {};
  return {
    mintAuthority: a.mint_authority ?? "unknown",
    freezeAuthority: a.freeze_authority ?? "unknown",
    honeypot: a.is_honeypot ?? "unknown",
    gtScore: a.gt_score == null ? null : Number(a.gt_score),
  };
}

export async function tokenMarket(mint: string): Promise<{ priceUsd: number; decimals: number; symbol: string }> {
  const a = (await cgGet(`/onchain/networks/solana/tokens/${mint}`, 30)).data?.attributes ?? {};
  if (a.price_usd == null || a.decimals == null) throw new Error(`No CoinGecko price for ${mint}`);
  return { priceUsd: Number(a.price_usd), decimals: Number(a.decimals), symbol: a.symbol };
}

// ponytail: 10s in-memory quote cache, single process; fine for a demo server.
const quoteCache = new Map<string, { at: number; quote: any }>();

async function jupiterQuote(inputMint: string, outputMint: string, amountRaw: string): Promise<any> {
  const key = `${inputMint}:${outputMint}:${amountRaw}`;
  const hit = quoteCache.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.quote;
  const res = await fetch(
    `${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw}&slippageBps=${SLIPPAGE_BPS}`,
  );
  const quote = await res.json();
  if (!res.ok || quote.error) throw new Error(`No Jupiter route: ${quote.error ?? res.status}`);
  quoteCache.set(key, { at: Date.now(), quote });
  return quote;
}

export async function quoteHarvest(inputMint: string, outputMint: string, amountRaw: string) {
  const [quote, inM, outM, outSafety] = await Promise.all([
    jupiterQuote(inputMint, outputMint, amountRaw), tokenMarket(inputMint), tokenMarket(outputMint), tokenSafety(outputMint),
  ]);
  const inAmount = Number(quote.inAmount) / 10 ** inM.decimals;
  const outAmount = Number(quote.outAmount) / 10 ** outM.decimals;
  const valueInUsd = inAmount * inM.priceUsd;
  const valueOutUsd = outAmount * outM.priceUsd;
  const priceImpact = Number(quote.priceImpactPct);
  return {
    quote, // passed back unchanged to /api/swap-tx
    in: { mint: inputMint, symbol: inM.symbol, amount: inAmount, valueUsd: valueInUsd, priceUsd: inM.priceUsd },
    out: { mint: outputMint, symbol: outM.symbol, amount: outAmount, valueUsd: valueOutUsd, priceUsd: outM.priceUsd, safety: outSafety },
    minOutAmount: Number(quote.otherAmountThreshold) / 10 ** outM.decimals,
    priceImpactPct: priceImpact * 100,
    route: (quote.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean),
    slippageBps: SLIPPAGE_BPS,
    check: checkQuote(priceImpact, valueInUsd, valueOutUsd, outSafety),
  };
}

// Pure: body for Jupiter's /swap. By default Jupiter pays a WSOL input from native SOL, which would sell the
// wrong asset: the SOL position we list is the wrapped balance (plan 008).
export function swapRequestBody(quote: any, userPublicKey: string) {
  return { quoteResponse: quote, userPublicKey, dynamicComputeUnitLimit: true, wrapAndUnwrapSol: quote.inputMint !== WSOL };
}

// Unsigned swap transaction for the user's wallet to sign. The server never signs.
export async function buildSwapTx(quote: any, userPublicKey: string): Promise<{ swapTransaction: string; lastValidBlockHeight: number }> {
  const res = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(swapRequestBody(quote, userPublicKey)),
  });
  const json = await res.json();
  if (!res.ok || !json.swapTransaction) throw new Error(`Jupiter swap build failed: ${json.error ?? res.status}`);
  if (json.simulationError) throw new Error(`Swap simulation failed: ${JSON.stringify(json.simulationError).slice(0, 200)}`);
  return { swapTransaction: json.swapTransaction, lastValidBlockHeight: json.lastValidBlockHeight };
}

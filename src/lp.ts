import { balanceDeltas, WSOL } from "./record.ts";

// Liquidity-pool moves (plan 017). Programs whose adds and removes CoinGecko's liquidity_events also
// track on Solana (checked 15 Dec 2026), so detection can be cross-checked against it.
export const LP_PROGRAMS: Record<string, string> = {
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: "Meteora DAMM v2",
};

export type LpMove = {
  kind: "add" | "remove";
  dex: string;
  share: { mint: string; amount: number }; // the LP token or position NFT received (add) or given up (remove)
  tokens: { mint: string; amount: number }[]; // what went into the pool (add) or came out (remove), positive
};

// Pure: a transaction (jsonParsed) as an LP move for `wallet`, or null. Add: one mint in (the share), the
// pool's tokens out; remove: the reverse. SOL amounts include rent for accounts the pool program opens or
// closes (about 0.003 SOL on Meteora), so they can differ slightly from the pool's own figures.
export function lpMoveFromTx(tx: any, wallet: string): LpMove | null {
  if (!tx || tx.meta?.err) return null;
  const ix = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions ?? []).flatMap((x: any) => x.instructions)];
  const program = ix.map((i: any) => i.programId).find((p: string) => p in LP_PROGRAMS);
  if (!program) return null;
  // SOL dust (a lamport of rounding when the SOL went to another account) would pass for a pool token.
  const d = [...balanceDeltas(tx, wallet)].filter(([m, v]) => (m === WSOL ? Math.abs(v) >= 1e-5 : v !== 0));
  const ins = d.filter(([, v]) => v > 0), outs = d.filter(([, v]) => v < 0);
  const pick = (share: [string, number][], tokens: [string, number][], kind: LpMove["kind"]): LpMove | null =>
    share.length === 1 && tokens.length === 2 // both pool tokens: a swap through the same program is one in, one out
      ? { kind, dex: LP_PROGRAMS[program], share: { mint: share[0][0], amount: Math.abs(share[0][1]) }, tokens: tokens.map(([mint, v]) => ({ mint, amount: Math.abs(v) })) }
      : null;
  return pick(ins, outs, "add") ?? pick(outs, ins, "remove");
}

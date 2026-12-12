// Minimal Solana JSON-RPC: only what the server needs (transaction status).
export async function rpc(method: string, params: unknown[]): Promise<any> {
  const url = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(`RPC ${method}: ${json.error.message}`);
  return json.result;
}

export type TxStatus = { status: "pending" | "processed" | "confirmed" | "finalized"; failed: boolean; error: unknown };

export async function txStatus(signature: string): Promise<TxStatus> {
  const r = await rpc("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
  const s = r?.value?.[0];
  if (!s) return { status: "pending", failed: false, error: null };
  return { status: s.confirmationStatus ?? "processed", failed: s.err != null, error: s.err };
}

// Parsed confirmed transaction, or null if the RPC doesn't have it yet.
export async function getTransaction(signature: string): Promise<any | null> {
  return rpc("getTransaction", [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
}

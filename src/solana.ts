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

// Parsed confirmed transaction, or null if the RPC doesn't have it yet. Version 1 transactions exist since
// 2026 and parse the same way; asking for at most version 0 makes the RPC refuse them.
export async function getTransaction(signature: string): Promise<any | null> {
  return rpc("getTransaction", [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
}

// Several calls in one HTTP request (JSON-RPC batch); results in the order asked.
export async function rpcBatch(calls: { method: string; params: unknown[] }[]): Promise<any[]> {
  if (!calls.length) return [];
  const url = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  let res: Response | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls.map((c, id) => ({ jsonrpc: "2.0", id, ...c }))),
    });
    if (res.status !== 429) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); // rate limited: back off and retry
  }
  if (!res!.ok) throw new Error(`RPC batch: HTTP ${res!.status}`);
  const json = await res!.json();
  if (!Array.isArray(json)) throw new Error(`RPC batch: ${json?.error?.message ?? "not a batch response"}`);
  return calls.map((_, id) => {
    const r = json.find((x: any) => x.id === id);
    if (!r || r.error) throw new Error(`RPC ${calls[id].method}: ${r?.error?.message ?? "no result"}`);
    return r.result;
  });
}

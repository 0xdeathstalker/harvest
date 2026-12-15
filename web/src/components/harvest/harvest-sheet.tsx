import { useEffect, useMemo, useState } from "react"
import { useWallet } from "@solana/wallet-adapter-react"
import { Connection, VersionedTransaction } from "@solana/web3.js"
import {
  ArrowDownIcon,
  CheckIcon,
  CircleCheckIcon,
  ExternalLinkIcon,
  FileTextIcon,
  OctagonXIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  WalletIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, fetchRecord, waitForConfirmation, type HarvestRecord, type Loser, type Quote, type Twin } from "@/lib/api"
import { amount, pct, recordMoney, shortAddress, solscanTx } from "@/lib/format"
import { useMoney } from "@/lib/currency"
import { useIsMobile } from "@/lib/use-is-mobile"
import { holdPage } from "@/lib/route"
import { TokenAvatar } from "./token-avatar"
import { WalletPickerDialog } from "./wallet-button"

const PERCENTS = [25, 50, 100] as const

// Only used so the wallet adapter knows the cluster (mainnet). The wallet itself sends the
// transaction via signAndSendTransaction; confirmation is polled through our server's RPC.
const MAINNET = new Connection("https://api.mainnet-beta.solana.com")

type QuoteState = { status: "loading" } | { status: "error"; error: string } | { status: "done"; quote: Quote }
type SignState =
  | { step: "idle" }
  | { step: "building" }
  | { step: "approve" }
  | { step: "confirming"; signature: string; seen: string }
  | { step: "done"; signature: string; record: HarvestRecord | null; recordError?: string }
  | { step: "timeout"; signature: string }
  | { step: "failed"; signature: string } // landed onchain but reverted
  | { step: "error"; error: string }

function decodeTx(b64: string) {
  return VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
}

function Verdict({ quote }: { quote: Quote }) {
  const { verdict, reasons } = quote.check
  const { mintAuthority, freezeAuthority } = quote.out.safety
  // Only claim what CoinGecko actually reported: "unknown" is not "no".
  if (verdict === "ok" && (mintAuthority !== "no" || freezeAuthority !== "no"))
    return (
      <Alert variant="warning">
        <TriangleAlertIcon />
        <AlertTitle>Price checks passed, token safety not fully known</AlertTitle>
        <AlertDescription>
          Price impact is under 2% and you receive within 3% of CoinGecko market value. CoinGecko doesn't report whether the
          twin has a mint or freeze authority, so check the token before signing.
        </AlertDescription>
      </Alert>
    )
  if (verdict === "ok")
    return (
      <Alert variant="success">
        <CircleCheckIcon />
        <AlertTitle>All checks passed</AlertTitle>
        <AlertDescription>
          Price impact is under 2%, you receive within 3% of CoinGecko market value, and the twin has no mint or freeze
          authority.
        </AlertDescription>
      </Alert>
    )
  return (
    <Alert variant={verdict === "block" ? "block" : "warning"}>
      {verdict === "block" ? <OctagonXIcon /> : <TriangleAlertIcon />}
      <AlertTitle>{verdict === "block" ? "Blocked: this swap is too risky" : "Check before signing"}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        {verdict === "block" && <p className="mt-1">Try a smaller size or a different twin.</p>}
      </AlertDescription>
    </Alert>
  )
}

function SafetyBadges({ quote }: { quote: Quote }) {
  const s = quote.out.safety
  const flag = (v: string, label: string) =>
    v === "no" ? (
      <Badge variant="success"><CheckIcon data-icon="inline-start" />No {label}</Badge>
    ) : v === "yes" ? (
      <Badge variant="destructive"><OctagonXIcon data-icon="inline-start" />Has {label}</Badge>
    ) : (
      <Badge variant="outline">{label}: unknown</Badge>
    )
  return (
    <div className="flex flex-wrap gap-1.5">
      {flag(s.mintAuthority, "mint authority")}
      {flag(s.freezeAuthority, "freeze authority")}
      {s.honeypot === "yes" ? <Badge variant="destructive">Honeypot</Badge> : <Badge variant="outline">Honeypot: {s.honeypot}</Badge>}
      <Badge variant="outline">GT score {s.gtScore == null ? "—" : s.gtScore.toFixed(0)}</Badge>
    </div>
  )
}

function SwapSide({ label, value, amt, symbol }: { label: string; value: string; amt: number; symbol: string }) {
  return (
    <div className="rounded-xl border px-4 py-3">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">≈ {value}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="truncate text-2xl font-semibold tracking-tight tabular-nums">{amount(amt)}</span>
        <span className="flex shrink-0 items-center gap-2 font-medium">
          <TokenAvatar symbol={symbol} className="size-6" />
          {symbol}
        </span>
      </div>
    </div>
  )
}

export function HarvestSheet({
  loser,
  twin,
  analysedWallet,
  onClose,
  onConfirmed,
  onRecord,
  onAnalyseConnected,
}: {
  loser: Loser
  twin: Twin
  analysedWallet: string
  onClose: () => void
  onConfirmed: () => void
  onRecord: (r: HarvestRecord) => void
  onAnalyseConnected: (wallet: string) => void
}) {
  const { money, price, fx } = useMoney()
  const isMobile = useIsMobile()
  const { publicKey, sendTransaction } = useWallet()
  const connected = publicKey?.toBase58() ?? null
  const [percent, setPercent] = useState<number>(25)
  const [reload, setReload] = useState(0)
  // Keyed by the quote's inputs: a new amount or twin shows "loading" and clears the override, without a reset in the effect.
  const key = [loser.mint, loser.balanceRaw, twin.mint, percent, reload].join("|")
  const [fetched, setFetched] = useState<QuoteState & { key: string }>({ status: "loading", key: "" })
  const quote: QuoteState = fetched.key === key ? fetched : { status: "loading" }
  const [overrideKey, setOverrideKey] = useState<string | null>(null)
  const override = overrideKey === key
  const setOverride = (on: boolean) => setOverrideKey(on ? key : null)
  const [sign, setSign] = useState<SignState>({ step: "idle" })
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    let live = true
    api
      .quote(loser.mint, twin.mint, loser.balanceRaw, percent)
      .then((q) => live && setFetched({ status: "done", quote: q, key }))
      .catch((e: Error) => live && setFetched({ status: "error", error: e.message, key }))
    return () => {
      live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key holds every input the quote reads

  const q = quote.status === "done" ? quote.quote : null
  // Realised loss estimate uses the same method as the CSV record: amount × (CoinGecko price − average buy).
  const lossEstimate = q && loser.avgBuyUsd != null ? q.in.valueUsd - q.in.amount * loser.avgBuyUsd : null
  const busy = ["building", "approve", "confirming"].includes(sign.step)
  useEffect(() => (busy ? holdPage() : undefined), [busy])
  const finished = sign.step === "done" || sign.step === "timeout" || sign.step === "failed"
  const sameWallet = connected === analysedWallet
  const canSign = !!q && sameWallet && (q.check.verdict !== "block" || override) && !busy && !finished

  const signLabel = useMemo(() => {
    if (!connected) return "Connect a wallet to sign"
    if (!sameWallet) return "Connected wallet differs"
    if (sign.step === "building") return "Building transaction…"
    if (sign.step === "approve") return "Approve in your wallet…"
    if (sign.step === "confirming") return "Confirming on Solana…"
    return "Sign in wallet"
  }, [connected, sameWallet, sign.step])

  const announcement = busy
    ? signLabel
    : sign.step === "done"
      ? "Harvest confirmed."
      : sign.step === "failed"
        ? "The swap failed onchain."
        : sign.step === "timeout"
          ? "The swap is not confirmed yet."
          : ""

  async function onSign() {
    if (!q || !connected) return
    let walletAsked = false // before this, nothing can have been sent
    try {
      setSign({ step: "building" })
      const built = await api.swapTx(q.quote, connected)
      const tx = decodeTx(built.swapTransaction)
      setSign({ step: "approve" })
      walletAsked = true
      const signature = await sendTransaction(tx, MAINNET)
      setSign({ step: "confirming", signature, seen: "sent" })
      const status = await waitForConfirmation(signature, (s) =>
        setSign((cur) => (cur.step === "confirming" ? { ...cur, seen: s.status } : cur))
      )
      if (status.failed) return setSign({ step: "failed", signature })
      if (status.status === "pending") return setSign({ step: "timeout", signature })
      setSign({ step: "done", signature, record: null })
      onConfirmed()
      toast.add({ title: "Harvested", description: `${loser.symbol} into ${q.out.symbol}. Building your record…`, type: "success" })
      try {
        const record = await fetchRecord(signature, connected, fx.code, { inMint: loser.mint, outMint: twin.mint })
        onRecord(record)
        setSign({ step: "done", signature, record })
      } catch (e) {
        setSign({ step: "done", signature, record: null, recordError: (e as Error).message })
      }
    } catch (e) {
      const msg = (e as Error).message ?? String(e)
      const rejected = walletAsked && /reject|denied|cancel/i.test(msg)
      const error = rejected
        ? "You rejected the request in your wallet. Nothing was sent."
        : walletAsked
          ? `${msg} Check your wallet's recent activity before trying again.`
          : `${msg} Nothing was sent.`
      setSign({ step: "error", error })
      if (rejected) toast.add({ title: "Request rejected", description: "Nothing was sent. You can sign again.", type: "info" })
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className="gap-0 data-[side=bottom]:max-h-[92svh] data-[side=right]:w-full data-[side=right]:sm:max-w-md data-[side=bottom]:rounded-t-3xl"
      >
        <SheetHeader className="border-b">
          <SheetTitle>
            Harvest {loser.symbol} into {q?.out.symbol ?? twin.coinId}
          </SheetTitle>
          <SheetDescription>
            Twin: {twin.coinId} · r = {twin.correlation.toFixed(3)} over {twin.days} days
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
          {sign.step === "done" || sign.step === "timeout" || sign.step === "failed" ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              {sign.step === "done" ? (
                <CircleCheckIcon className="size-10 text-gain" />
              ) : sign.step === "failed" ? (
                <OctagonXIcon className="size-10 text-destructive" />
              ) : (
                <TriangleAlertIcon className="size-10 text-warn" />
              )}
              <h3 className="text-lg font-semibold">{sign.step === "done" ? "Harvested" : sign.step === "failed" ? "The swap failed onchain" : "Not confirmed yet"}</h3>
              <p className="text-sm text-muted-foreground">
                {sign.step === "done"
                  ? sign.record
                    ? `Sold ${amount(sign.record.sold_amount)} ${sign.record.sold_symbol} for ${amount(sign.record.received_amount)} ${sign.record.received_symbol}, as confirmed onchain.`
                    : sign.recordError ?? "Building your record from the confirmed transaction…"
                  : sign.step === "failed"
                    ? "Nothing was swapped and your tokens are unchanged. Only the network fee was charged. Prices may have moved past the slippage limit; close this and get a fresh quote."
                    : "It may still land, so don't sign again yet. Check Solscan, then add it from the harvest log by signature."}
              </p>
              {sign.step === "done" && sign.record && (
                <div className="flex w-full justify-between rounded-xl border px-4 py-3 text-sm">
                  <span className="text-muted-foreground">Realised PnL (estimate)</span>
                  <span className={sign.record.realised_pnl_usd != null && sign.record.realised_pnl_usd < 0 ? "font-semibold text-loss tabular-nums" : "font-semibold tabular-nums"}>
                    {recordMoney(sign.record, sign.record.realised_pnl_usd, { signed: true })}
                  </span>
                </div>
              )}
              {sign.step === "done" && !sign.record && !sign.recordError && <Spinner />}
              <Button variant="outline" render={<a href={solscanTx(sign.signature)} target="_blank" rel="noopener" />} nativeButton={false}>
                View on Solscan
                <ExternalLinkIcon data-icon="inline-end" />
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">Amount to sell</span>
                <ToggleGroup
                  variant="outline"
                  spacing={0}
                  value={[String(percent)]}
                  onValueChange={(v: string[]) => v[0] && setPercent(Number(v[0]))}
                  disabled={busy}
                >
                  {PERCENTS.map((p) => (
                    <ToggleGroupItem key={p} value={String(p)} className="px-3.5 tabular-nums">
                      {p}%
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {quote.status === "loading" && (
                <div className="flex flex-col gap-3" aria-busy="true">
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-16 rounded-xl" />
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Spinner className="size-3.5" />
                    Getting a Jupiter quote and CoinGecko prices…
                  </p>
                </div>
              )}

              {quote.status === "error" && (
                <Alert variant="destructive">
                  <OctagonXIcon />
                  <AlertTitle>Could not get a quote</AlertTitle>
                  <AlertDescription className="flex flex-col items-start gap-2">
                    {quote.error}
                    <Button variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {q && (
                <>
                  <div className="flex flex-col">
                    <SwapSide label="You sell" value={money(q.in.valueUsd)} amt={q.in.amount} symbol={q.in.symbol} />
                    <span className="relative z-10 mx-auto -my-2.5 flex size-7 items-center justify-center rounded-lg border bg-background text-muted-foreground">
                      <ArrowDownIcon className="size-3.5" />
                    </span>
                    <SwapSide label="You receive (quote)" value={money(q.out.valueUsd)} amt={q.out.amount} symbol={q.out.symbol} />
                  </div>

                  <Verdict quote={q} />

                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
                    <dt className="text-muted-foreground">Realised PnL (estimate)</dt>
                    <dd className={lossEstimate != null && lossEstimate < 0 ? "text-right font-medium text-loss tabular-nums" : "text-right font-medium tabular-nums"}>
                      {money(lossEstimate, { signed: true })}
                    </dd>
                    <dt className="text-muted-foreground">Cost basis used</dt>
                    <dd className="text-right font-medium tabular-nums">{price(loser.avgBuyUsd)} avg buy · CoinGecko</dd>
                    <dt className="text-muted-foreground">Price impact</dt>
                    <dd className="text-right font-medium tabular-nums">{pct(q.priceImpactPct)}</dd>
                    <dt className="text-muted-foreground">Minimum received</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {amount(q.minOutAmount)} {q.out.symbol}
                    </dd>
                    <dt className="text-muted-foreground">Slippage tolerance</dt>
                    <dd className="text-right font-medium tabular-nums">{pct(q.slippageBps / 100)}</dd>
                    <dt className="text-muted-foreground">Route</dt>
                    <dd className="text-right font-medium">{q.route.join(" → ") || "—"}</dd>
                  </dl>

                  <Separator />

                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">
                      Twin safety <span className="font-normal text-muted-foreground">· CoinGecko token info</span>
                    </span>
                    <SafetyBadges quote={q} />
                  </div>

                  {q.check.verdict === "block" && (
                    <Field orientation="horizontal">
                      <Checkbox id="override" checked={override} onCheckedChange={(c) => setOverride(c === true)} disabled={busy} />
                      <FieldLabel htmlFor="override" className="font-normal">
                        I understand the risks above and want to sign anyway.
                      </FieldLabel>
                    </Field>
                  )}

                  {connected && !sameWallet && (
                    <Alert variant="warning">
                      <WalletIcon />
                      <AlertTitle>Connected wallet differs from the analysed one</AlertTitle>
                      <AlertDescription className="flex flex-col items-start gap-2">
                        You are viewing {shortAddress(analysedWallet)} but connected {shortAddress(connected)}. Only the analysed
                        wallet can sign its harvests.
                        <Button size="sm" onClick={() => onAnalyseConnected(connected)}>
                          Analyse connected wallet
                        </Button>
                      </AlertDescription>
                    </Alert>
                  )}

                  {sign.step === "confirming" && (
                    <div className="flex flex-col gap-1.5 rounded-xl border px-4 py-3 text-sm">
                      <span className="flex items-center gap-2"><CheckIcon className="size-4 text-gain" />Sent</span>
                      <span className="flex items-center gap-2">
                        {sign.seen === "sent" ? <Spinner /> : <CheckIcon className="size-4 text-gain" />}Processed
                      </span>
                      <span className="flex items-center gap-2"><Spinner />Confirmed</span>
                      <a className="mt-1 flex items-center gap-1.5 text-xs underline underline-offset-3" href={solscanTx(sign.signature)} target="_blank" rel="noopener">
                        View on Solscan <ExternalLinkIcon className="size-3" />
                      </a>
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">
                    Estimate, not tax advice. The final record uses the amounts actually swapped onchain.
                  </p>
                </>
              )}
            </>
          )}
        </div>

        <SheetFooter className="border-t">
          {finished ? (
            <Button size="lg" className="w-full" onClick={onClose}>
              <FileTextIcon data-icon="inline-start" />
              {sign.step === "done" ? "Done, view harvest log" : "Close"}
            </Button>
          ) : (
            <>
              {sign.step === "error" && (
                <Alert variant="destructive">
                  <OctagonXIcon />
                  <AlertTitle>Swap not completed</AlertTitle>
                  <AlertDescription className="break-words">{sign.error}</AlertDescription>
                </Alert>
              )}
              <Button size="lg" className="w-full" disabled={connected ? !canSign : false} onClick={connected ? onSign : () => setPickerOpen(true)}>
                {busy ? <Spinner data-icon="inline-start" /> : <WalletIcon data-icon="inline-start" />}
                {signLabel}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Your wallet shows the exact transaction before you approve. Harvest never holds your keys.
              </p>
            </>
          )}
        </SheetFooter>
        <p role="status" className="sr-only">{announcement}</p>
        <WalletPickerDialog open={pickerOpen} onOpenChange={setPickerOpen} />
      </SheetContent>
    </Sheet>
  )
}

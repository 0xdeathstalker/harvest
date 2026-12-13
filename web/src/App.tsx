import { useEffect, useState } from "react"
import { useWallet } from "@solana/wallet-adapter-react"
import { CheckIcon, CircleCheckIcon, CopyIcon, RefreshCwIcon } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { AppFooter, AppHeader } from "@/components/harvest/app-header"
import { ConnectHero } from "@/components/harvest/connect-hero"
import { HarvestLog } from "@/components/harvest/harvest-log"
import { HarvestSheet } from "@/components/harvest/harvest-sheet"
import { LoserTable } from "@/components/harvest/loser-table"
import { Steps } from "@/components/harvest/steps"
import { SummaryStats } from "@/components/harvest/summary-stats"
import { api, type HarvestRecord, type Loser, type LosersResponse, type Twin } from "@/lib/api"

type Load = { status: "idle" } | { status: "loading"; wallet: string } | { status: "error"; wallet: string; error: string } | { status: "done"; data: LosersResponse }

function CopyAddressButton({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
    } catch {
      toast.add({ title: "Could not copy", description: "Select the address and copy it manually.", type: "error" })
    }
  }
  return (
    <>
      <Button variant="ghost" size="icon-xs" aria-label="Copy address" onClick={copy}>
        {copied ? <CheckIcon className="text-gain" /> : <CopyIcon />}
      </Button>
      <span role="status" className="sr-only">{copied ? "Address copied" : ""}</span>
    </>
  )
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-3xl" />
        ))}
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            Reading balances and PnL from CoinGecko…
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export default function App() {
  const { publicKey } = useWallet()
  const [load, setLoad] = useState<Load>({ status: "idle" })
  const [rate, setRate] = useState(30)
  const [trade, setTrade] = useState<{ loser: Loser; twin: Twin } | null>(null)
  const [records, setRecords] = useState<HarvestRecord[]>([])
  const [exported, setExported] = useState(true)

  const analyse = (wallet: string) => {
    setLoad({ status: "loading", wallet })
    setTrade(null)
    api
      .losers(wallet)
      .then((data) => setLoad({ status: "done", data }))
      .catch((e: Error) => setLoad({ status: "error", wallet, error: e.message }))
  }

  // Connecting a wallet from the landing screen analyses it straight away.
  const connected = publicKey?.toBase58()
  useEffect(() => {
    if (connected && load.status === "idle") analyse(connected)
  }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps

  // Warn before closing the tab with records that have not been downloaded.
  useEffect(() => {
    if (exported) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    return () => window.removeEventListener("beforeunload", onUnload)
  }, [exported])

  const addRecord = (r: HarvestRecord) => {
    setRecords((rs) => (rs.some((x) => x.signature === r.signature) ? rs : [...rs, r]))
    setExported(false)
  }

  const wallet = load.status === "idle" ? null : load.status === "done" ? load.data.wallet : load.wallet
  const step = load.status === "done" ? (trade || records.length ? 2 : 1) : 0

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader onHome={() => (setLoad({ status: "idle" }), setTrade(null))} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {load.status === "idle" ? (
          <ConnectHero onAnalyse={analyse} />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  Wallet
                  <span className="truncate font-mono text-xs">{wallet}</span>
                  {wallet && <CopyAddressButton key={wallet} address={wallet} />}
                </div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your {new Date().getFullYear()} harvest</h1>
              </div>
              <Steps current={step} />
            </div>

            {load.status === "loading" && <LoadingState />}

            {load.status === "error" && (
              <Alert variant="destructive">
                <AlertTitle>Could not load this wallet</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  {load.error}
                  <Button variant="outline" size="sm" onClick={() => analyse(load.wallet)}>
                    <RefreshCwIcon data-icon="inline-start" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {load.status === "done" && (
              <>
                <SummaryStats data={load.data} rate={rate} onRate={setRate} />
                {load.data.losers.length === 0 ? (
                  <Empty className="border">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <CircleCheckIcon />
                      </EmptyMedia>
                      <EmptyTitle>Nothing to harvest</EmptyTitle>
                      <EmptyDescription>
                        No position in this wallet is below its average buy price. Stablecoins and positions under $1 are not
                        counted.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button variant="outline" onClick={() => setLoad({ status: "idle" })}>
                        Analyse another wallet
                      </Button>
                    </EmptyContent>
                  </Empty>
                ) : (
                  <LoserTable losers={load.data.losers} onHarvest={(loser, twin) => setTrade({ loser, twin })} />
                )}
                <HarvestLog wallet={load.data.wallet} records={records} onRecord={addRecord} onDownloaded={() => setExported(true)} />
              </>
            )}
          </div>
        )}
      </main>
      <AppFooter />

      {trade && load.status === "done" && (
        <HarvestSheet
          loser={trade.loser}
          twin={trade.twin}
          analysedWallet={load.data.wallet}
          onClose={() => setTrade(null)}
          onRecord={addRecord}
          onAnalyseConnected={analyse}
        />
      )}
    </div>
  )
}

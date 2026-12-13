import { useEffect, useRef, useState } from "react"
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
import { shortAddress } from "@/lib/format"
import { navigate, parseRoute, usePathname, walletPath } from "@/lib/route"

type Result = { status: "error"; error: string } | { status: "done"; data: LosersResponse }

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
  const path = usePathname()
  const route = parseRoute(path)
  const wallet = route.page === "wallet" ? route.address : null
  // Loaded wallets, by address: Back and Forward are instant, and a late response can't land on the wrong page.
  const [results, setResults] = useState<Record<string, Result>>({})
  const inFlight = useRef(new Set<string>())
  const result = wallet ? results[wallet] : undefined
  const [rate, setRate] = useState(30)
  const [trade, setTrade] = useState<{ wallet: string; loser: Loser; twin: Twin } | null>(null)
  const harvested = useRef(false) // a harvest changed this wallet's balances
  const [records, setRecords] = useState<HarvestRecord[]>([])
  const [exported, setExported] = useState(true)

  const fetchWallet = (w: string, { refresh = false } = {}) => {
    if (inFlight.current.has(w)) return
    inFlight.current.add(w)
    api
      .losers(w)
      .then((data) => setResults((rs) => ({ ...rs, [w]: { status: "done", data } })))
      .catch((e: Error) => {
        // A failed refresh keeps the figures already on screen, but says they're out of date.
        if (refresh) toast.add({ title: "Balances not updated after your harvest", description: e.message, type: "error" })
        else setResults((rs) => ({ ...rs, [w]: { status: "error", error: e.message } }))
      })
      .finally(() => inFlight.current.delete(w))
  }
  const forget = (w: string) => setResults(({ [w]: _, ...rest }) => rest)
  useEffect(() => {
    if (wallet && !results[wallet]) fetchWallet(wallet)
  }, [wallet, results])

  // An explicit "Analyse" always loads fresh figures; only Back and Forward reuse loaded ones.
  const analyse = (w: string, opts?: { replace?: boolean }) => {
    forget(w)
    setTrade(null)
    navigate(walletPath(w), opts)
  }

  // Connecting from the landing page opens that wallet. When the browser reconnects a remembered wallet on page
  // load, replace the entry: otherwise Back would lead to a page that sends you forward again.
  const connected = publicKey?.toBase58()
  const reconnecting = useRef(window.localStorage.getItem("walletName") !== null)
  useEffect(() => {
    if (!connected) return
    const replace = reconnecting.current
    reconnecting.current = false
    if (route.page === "landing" && !route.badAddress) analyse(connected, { replace })
  }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps

  // Name the page, and on navigation move focus to its heading so keyboard and screen reader users land there too.
  const lastPath = useRef(path)
  useEffect(() => {
    document.title = wallet ? `${shortAddress(wallet)} · Harvest` : "Harvest · realise your Solana losses, keep your exposure"
    if (lastPath.current === path) return
    lastPath.current = path
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true })
  }, [path, wallet])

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

  const openTrade = trade?.wallet === wallet ? trade : null
  const closeTrade = () => {
    setTrade(null)
    if (harvested.current && wallet) fetchWallet(wallet, { refresh: true })
    harvested.current = false
  }
  const step = result?.status === "done" ? (openTrade || records.length ? 2 : 1) : 0

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {route.page === "landing" ? (
          <ConnectHero key={route.badAddress} initial={route.badAddress} onAnalyse={analyse} />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  Wallet
                  <span className="truncate font-mono text-xs">{route.address}</span>
                  <CopyAddressButton key={route.address} address={route.address} />
                </div>
                <h1 tabIndex={-1} className="mt-1 text-2xl outline-none font-semibold tracking-tight sm:text-3xl">Your {new Date().getFullYear()} harvest</h1>
              </div>
              <Steps current={step} />
            </div>

            {!result && <LoadingState />}

            {result?.status === "error" && (
              <Alert variant="destructive">
                <AlertTitle>Could not load this wallet</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  {result.error}
                  <Button variant="outline" size="sm" onClick={() => forget(route.address)}>
                    <RefreshCwIcon data-icon="inline-start" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {result?.status === "done" && (
              <>
                <SummaryStats data={result.data} rate={rate} onRate={setRate} />
                {result.data.losers.length === 0 ? (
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
                      <Button variant="outline" onClick={() => navigate("/")}>
                        Analyse another wallet
                      </Button>
                    </EmptyContent>
                  </Empty>
                ) : (
                  <LoserTable key={route.address} losers={result.data.losers} onHarvest={(loser, twin) => setTrade({ wallet: route.address, loser, twin })} />
                )}
                <HarvestLog wallet={route.address} records={records} onRecord={addRecord} onDownloaded={() => setExported(true)} />
              </>
            )}
          </div>
        )}
      </main>
      <AppFooter />

      {openTrade && wallet && (
        <HarvestSheet
          loser={openTrade.loser}
          twin={openTrade.twin}
          analysedWallet={wallet}
          onClose={closeTrade}
          onRecord={(r) => {
            harvested.current = true
            addRecord(r)
          }}
          onAnalyseConnected={analyse}
        />
      )}
    </div>
  )
}

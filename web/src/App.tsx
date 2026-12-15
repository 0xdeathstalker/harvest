import { useEffect, useRef, useState } from "react"
import { useWallet } from "@solana/wallet-adapter-react"
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleCheckIcon,
  CopyIcon,
  RefreshCwIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
import { SwapHistory, useSwapHistory } from "@/components/harvest/swap-history"
import { TaxReport } from "@/components/harvest/tax-report"
import { LpMoves } from "@/components/harvest/lp-moves"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  api,
  type HarvestRecord,
  type LosersResponse,
  type Twin,
} from "@/lib/api"
import { shortAddress } from "@/lib/format"
import {
  isEvmAddress,
  linkTo,
  navigate,
  parseRoute,
  useHistoryState,
  usePathname,
  walletPath,
} from "@/lib/route"

// The harvest drawer is a history entry of its own, holding which token is sold and into which twin.
type Trade = { sell: string; twin: Twin }
const isTrade = (s: unknown): s is Trade => {
  const t = s as Partial<Trade> | null
  return (
    typeof t?.sell === "string" &&
    typeof t.twin?.mint === "string" &&
    typeof t.twin.correlation === "number"
  )
}

type Result =
  { status: "error"; error: string } | { status: "done"; data: LosersResponse }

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
      toast.add({
        title: "Could not copy",
        description: "Select the address and copy it manually.",
        type: "error",
      })
    }
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Copy address"
        onClick={copy}
      >
        {copied ? <CheckIcon className="text-gain" /> : <CopyIcon />}
      </Button>
      <span role="status" className="sr-only">
        {copied ? "Address copied" : ""}
      </span>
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
  const historyState = useHistoryState()
  const trade = isTrade(historyState) ? historyState : null
  const harvested = useRef<string | null>(null) // wallet whose balances a harvest just changed
  const [records, setRecords] = useState<HarvestRecord[]>([])
  const [downloaded, setDownloaded] = useState<HarvestRecord[]>([])
  const exported = records.every((r) => downloaded.includes(r))

  const fetchWallet = (w: string, { refresh = false } = {}) => {
    if (inFlight.current.has(w)) return
    inFlight.current.add(w)
    api
      .losers(w)
      .then((data) =>
        setResults((rs) => ({ ...rs, [w]: { status: "done", data } }))
      )
      .catch((e: Error) => {
        // A failed refresh keeps the figures already on screen, but says they're out of date.
        if (refresh)
          toast.add({
            title: "Balances not updated after your harvest",
            description: e.message,
            type: "error",
          })
        else
          setResults((rs) => ({
            ...rs,
            [w]: { status: "error", error: e.message },
          }))
      })
      .finally(() => inFlight.current.delete(w))
  }
  const forget = (w: string) =>
    setResults((rs) =>
      Object.fromEntries(Object.entries(rs).filter(([k]) => k !== w))
    )
  useEffect(() => {
    if (wallet && !results[wallet]) fetchWallet(wallet)
  }, [wallet, results])

  // An explicit "Analyse" always loads fresh figures; only Back and Forward reuse loaded ones.
  const analyse = (w: string, opts?: { replace?: boolean }) => {
    forget(w)
    navigate(walletPath(w), opts)
  }

  // Connecting from the landing page opens that wallet. When the browser reconnects a remembered wallet on page
  // load, replace the entry: otherwise Back would lead to a page that sends you forward again.
  const connected = publicKey?.toBase58()
  const reconnecting = useRef(
    window.localStorage.getItem("walletName") !== null
  )
  useEffect(() => {
    if (!connected) return
    const replace = reconnecting.current
    reconnecting.current = false
    if (route.page === "landing" && !route.badAddress)
      analyse(connected, { replace })
  }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps

  // Name the page, and on navigation move focus to its heading so keyboard and screen reader users land there too.
  const lastPath = useRef(path)
  useEffect(() => {
    document.title = wallet
      ? `${shortAddress(wallet)} · Harvest`
      : "Harvest · realise your Solana losses, keep your exposure"
    if (lastPath.current === path) return
    lastPath.current = path
    document
      .querySelector<HTMLElement>("main h1")
      ?.focus({ preventScroll: true })
  }, [path, wallet])

  // Warn before closing the tab with records that have not been downloaded.
  useEffect(() => {
    if (exported) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    return () => window.removeEventListener("beforeunload", onUnload)
  }, [exported])

  const addRecord = (r: HarvestRecord) => {
    setRecords((rs) =>
      rs.some((x) => x.signature === r.signature && x.wallet === r.wallet)
        ? rs
        : [...rs, r]
    )
  }

  const walletRecords = records.filter((r) => r.wallet === wallet)
  const history = useSwapHistory(wallet ?? "") // shared by the Swap history and Tax report tabs

  // Looked up in the loaded wallet, so a refresh or Forward reopens the drawer with the current balance.
  const loser =
    result?.status === "done"
      ? result.data.losers.find((l) => l.mint === trade?.sell)
      : undefined
  const drawerOpen = !!(trade && loser)
  useEffect(() => {
    if (trade && result?.status === "done" && !loser)
      navigate(path, { replace: true }) // no longer a loss
  }, [trade, result, loser, path])

  const closing = useRef(false) // history.back() is asynchronous: a second close must not go back twice
  const closeDrawer = () => {
    if (closing.current) return
    closing.current = true
    window.history.back()
  }
  useEffect(() => {
    if (!drawerOpen) closing.current = false
  }, [drawerOpen])

  // Balances refresh once the drawer is closed, so the result stays readable until then.
  useEffect(() => {
    if (!harvested.current || drawerOpen) return
    fetchWallet(harvested.current, { refresh: true })
    harvested.current = null
  }, [drawerOpen])

  const step =
    result?.status === "done" ? (drawerOpen || walletRecords.length ? 2 : 1) : 0

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader evm={route.page === "wallet" && isEvmAddress(route.address)} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {route.page === "landing" ? (
          <ConnectHero
            key={route.badAddress}
            initial={route.badAddress}
            onAnalyse={analyse}
          />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <Button
                  variant="ghost"
                  size="sm"
                  className="mb-2 -ml-2 text-muted-foreground"
                  nativeButton={false}
                  render={<a {...linkTo("/")} />}
                >
                  <ArrowLeftIcon data-icon="inline-start" />
                  Change wallet
                </Button>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  Wallet
                  <span className="truncate font-mono text-xs">
                    {route.address}
                  </span>
                  <CopyAddressButton
                    key={route.address}
                    address={route.address}
                  />
                </div>
                <h1
                  tabIndex={-1}
                  className="mt-1 text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
                >
                  Your {new Date().getFullYear()} harvest
                </h1>
              </div>
              <Steps current={step} />
            </div>

            {!result && <LoadingState />}

            {result?.status === "error" && (
              <Alert variant="destructive">
                <AlertTitle>Could not load this wallet</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  {result.error}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => forget(route.address)}
                  >
                    <RefreshCwIcon data-icon="inline-start" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {result?.status === "done" && (
              <>
                <SummaryStats data={result.data} rate={rate} onRate={setRate} />
                <Tabs defaultValue="harvest" className="gap-6">
                  <TabsList>
                    <TabsTrigger value="harvest">Harvest</TabsTrigger>
                    <TabsTrigger value="history">Swap history</TabsTrigger>
                    <TabsTrigger value="tax">Tax report</TabsTrigger>
                  </TabsList>
                  <TabsContent value="harvest" className="flex flex-col gap-6">
                    {result.data.losers.length === 0 ? (
                      <Empty className="border">
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <CircleCheckIcon />
                          </EmptyMedia>
                          <EmptyTitle>Nothing to harvest</EmptyTitle>
                          <EmptyDescription>
                            No position in this wallet is below its average buy
                            price. Stablecoins and positions under $0.10 are not
                            counted.
                          </EmptyDescription>
                        </EmptyHeader>
                        <EmptyContent>
                          <Button
                            variant="outline"
                            onClick={() => navigate("/")}
                          >
                            Analyse another wallet
                          </Button>
                        </EmptyContent>
                      </Empty>
                    ) : (
                      <LoserTable
                        key={route.address}
                        losers={result.data.losers}
                        onHarvest={(l, twin) =>
                          navigate(path, {
                            state: { sell: l.mint, twin } satisfies Trade,
                          })
                        }
                      />
                    )}
                    {!isEvmAddress(route.address) && (
                      <HarvestLog
                        key={"log-" + route.address}
                        wallet={route.address}
                        records={walletRecords}
                        onRecord={addRecord}
                        onDownloaded={() =>
                          setDownloaded((d) => [...d, ...walletRecords])
                        }
                      />
                    )}
                  </TabsContent>
                  <TabsContent value="history">
                    <SwapHistory
                      key={"history-" + route.address}
                      wallet={route.address}
                      history={history}
                    />
                  </TabsContent>
                  <TabsContent value="tax" className="flex flex-col gap-6">
                    <TaxReport
                      wallet={route.address}
                      history={history}
                      records={walletRecords}
                    />
                    {!isEvmAddress(route.address) && (
                      <LpMoves
                        key={"lp-" + route.address}
                        wallet={route.address}
                        year={history.year}
                      />
                    )}
                  </TabsContent>
                </Tabs>
              </>
            )}
          </div>
        )}
      </main>
      <AppFooter />

      {trade && loser && wallet && (
        <HarvestSheet
          key={trade.sell + trade.twin.mint}
          loser={loser}
          twin={trade.twin}
          analysedWallet={wallet}
          onClose={closeDrawer}
          onConfirmed={() => (harvested.current = wallet)}
          onRecord={addRecord}
          onAnalyseConnected={(w) => analyse(w, { replace: true })}
        />
      )}
    </div>
  )
}

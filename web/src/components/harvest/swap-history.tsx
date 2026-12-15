import { useEffect, useRef, useState } from "react"
import { DownloadIcon, HistoryIcon, SearchIcon, SquareIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Progress } from "@/components/ui/progress"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api, type HistorySwap } from "@/lib/api"
import { useCurrency } from "@/lib/currency"
import { saveCsv, toCsv } from "@/lib/csv"
import { amount, money, solscanTx } from "@/lib/format"
import { historyRows } from "@/lib/history"
import { TokenAvatar } from "./token-avatar"

const SHOWN = 200 // the table shows the newest swaps; the CSV has them all

export type HistoryState = {
  wallet: string
  status: "idle" | "loading" | "done" | "stopped" | "error"
  swaps: HistorySwap[]
  skipped: string[]
  currency: string
  reachedUtc: number | null
  note: string | null
  error?: string
}
export type History = {
  s: HistoryState
  load: () => void
  stop: () => void
  year: number
}

// The year's swaps for a wallet, loaded once and shared by the Swap history and Tax report tabs.
export function useSwapHistory(wallet: string): History {
  const { fx } = useCurrency()
  const year = new Date().getUTCFullYear()
  const idle = (currency: string): HistoryState => ({
    wallet,
    status: "idle",
    swaps: [],
    skipped: [],
    currency,
    reachedUtc: null,
    note: null,
  })
  const [state, setS] = useState<HistoryState>(() => idle(fx.code))
  // Each load is a run; Stop, another wallet or leaving the page starts a new one, and an old loop stops writing.
  const run = useRef(0)
  useEffect(() => () => void run.current++, [wallet])
  const s = state.wallet === wallet ? state : idle(fx.code)

  async function load() {
    const me = ++run.current
    // Stop moves run on by one: the page in flight still lands, then the loop ends. A newer load moves it further.
    const live = () => run.current - me <= 1
    const currency = fx.code
    setS({ ...idle(currency), status: "loading" })
    let cursor: string | null = null
    try {
      do {
        const page = await api.history(wallet, year, currency, cursor)
        if (!live()) return
        cursor = page.next
        setS((p) => ({
          ...p,
          swaps: [...p.swaps, ...page.swaps],
          skipped: [...p.skipped, ...page.skipped],
          reachedUtc: page.reachedUtc,
          note: page.note,
        }))
      } while (cursor && run.current === me)
      if (live()) setS((p) => ({ ...p, status: cursor ? "stopped" : "done" }))
    } catch (e) {
      if (live())
        setS((p) => ({ ...p, status: "error", error: (e as Error).message }))
    }
  }
  return { s, load, stop: () => void run.current++, year }
}

export function SwapHistory({
  wallet,
  history,
}: {
  wallet: string
  history: History
}) {
  const { fx } = useCurrency()
  const { s, load, year } = history
  const start = Date.UTC(year, 0, 1) / 1000
  const [filter, setFilter] = useState("")

  const now = Math.max(s.reachedUtc ?? 0, Date.UTC(year, 11, 31) / 1000) // progress runs from the year's end back to its start
  const progress =
    s.reachedUtc == null
      ? 0
      : Math.min(100, Math.max(2, ((now - s.reachedUtc) / (now - start)) * 100))
  const q = filter.trim().toLowerCase()
  const matching = q
    ? s.swaps.filter((x) =>
        [x.sold.symbol, x.received.symbol, x.sold.mint, x.received.mint].some(
          (v) => v?.toLowerCase().includes(q)
        )
      )
    : s.swaps
  const unpriced = s.swaps.filter(
    (x) => x.sold.priceUsd == null || x.received.priceUsd == null
  ).length
  const value = (x: HistorySwap) =>
    x.sold.priceUsd == null
      ? "—"
      : x.fx
        ? money(x.sold.amount * x.sold.priceUsd, {
            code: s.currency,
            perUsd: x.fx.rate,
          })
        : money(x.sold.amount * x.sold.priceUsd)
  const download = () => {
    const csv = toCsv(historyRows(s.swaps, s.skipped, s.currency), {
      wallet,
      generatedAt: new Date().toISOString(),
    })
    saveCsv(`harvest-swaps-${year}-${wallet.slice(0, 4)}.csv`, csv)
  }

  if (s.status === "idle")
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HistoryIcon />
          </EmptyMedia>
          <EmptyTitle>Every swap in {year}, priced</EmptyTitle>
          <EmptyDescription>
            Reads this wallet's swaps since 1 January and prices both sides at
            the time of each one, in {fx.code.toUpperCase()}. Recent swaps use
            CoinGecko's trade prices; older ones the 1-minute candle before the
            swap.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={load}>Load swap history</Button>
        </EmptyContent>
      </Empty>
    )

  const busy = s.status === "loading"
  return (
    <Card>
      <CardHeader>
        <CardTitle>Swaps in {year}</CardTitle>
        <CardDescription>
          {s.swaps.length.toLocaleString("en-US")} swaps
          {unpriced > 0 && `, ${unpriced} without a price`}
          {s.skipped.length > 0 &&
            ` · ${s.skipped.length} other transactions`}{" "}
          · values in {s.currency.toUpperCase()} at each swap's rate
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="min-w-0 flex-1 sm:max-w-64">
            <InputGroupInput
              placeholder="Filter tokens"
              aria-label="Filter tokens"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
          </InputGroup>
          {busy ? (
            <Button variant="outline" onClick={history.stop}>
              <SquareIcon data-icon="inline-start" />
              Stop
            </Button>
          ) : (
            <Button
              disabled={!s.swaps.length && !s.skipped.length}
              onClick={download}
            >
              <DownloadIcon data-icon="inline-start" />
              CSV
            </Button>
          )}
        </div>
        {busy && (
          <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            <Progress value={progress} aria-label="Reading swap history" />
            Reading back to{" "}
            {s.reachedUtc
              ? new Date(s.reachedUtc * 1000).toISOString().slice(0, 10)
              : "…"}
            . Busy wallets take a while.
          </div>
        )}
        {s.status === "error" && (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-col items-start gap-2">
              {s.error}
              <Button variant="outline" size="sm" onClick={load}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {(s.note || s.status === "stopped") && (
          <Alert variant="warning">
            <AlertDescription>
              {s.note ??
                `Stopped. Swaps before ${new Date((s.reachedUtc ?? start) * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC aren't included.`}
            </AlertDescription>
          </Alert>
        )}
        {s.status === "done" && !s.swaps.length ? (
          <p className="text-sm text-muted-foreground">No swaps in {year}.</p>
        ) : (
          <div className="-mx-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Date (UTC)</TableHead>
                  <TableHead>Sold</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Received
                  </TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="hidden pr-5 text-right sm:table-cell">
                    Price from
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matching.slice(0, SHOWN).map((x) => (
                  <TableRow key={x.signature}>
                    <TableCell className="pl-5 tabular-nums">
                      <a
                        className="underline-offset-3 hover:underline"
                        href={solscanTx(x.signature)}
                        target="_blank"
                        rel="noopener"
                      >
                        {/* Phones drop the year (the tab's own) so the value column fits. */}
                        <span className="hidden sm:inline">
                          {new Date(x.time * 1000).toISOString().slice(0, 5)}
                        </span>
                        {new Date(x.time * 1000)
                          .toISOString()
                          .slice(5, 16)
                          .replace("T", " ")}
                      </a>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <TokenAvatar
                          symbol={x.sold.symbol ?? "?"}
                          className="size-6"
                        />
                        <span className="tabular-nums">
                          {amount(x.sold.amount)}{" "}
                          {x.sold.symbol ?? x.sold.mint.slice(0, 4) + "…"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex items-center gap-2">
                        <TokenAvatar
                          symbol={x.received.symbol ?? "?"}
                          className="size-6"
                        />
                        <span className="tabular-nums">
                          {amount(x.received.amount)}{" "}
                          {x.received.symbol ??
                            x.received.mint.slice(0, 4) + "…"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {value(x)}
                      {x.anomalous && (
                        <Badge variant="warning" className="ml-2">
                          Anomalous
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="hidden pr-5 text-right text-xs text-muted-foreground sm:table-cell">
                      {x.source === "coingecko"
                        ? "CoinGecko trade"
                        : "1-min candle"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      <CardFooter className="text-xs text-muted-foreground">
        {matching.length > SHOWN
          ? `Showing the newest ${SHOWN} of ${matching.length.toLocaleString("en-US")} · the CSV has every swap · `
          : ""}
        Data by Coingecko API · Estimate, not tax advice
      </CardFooter>
    </Card>
  )
}

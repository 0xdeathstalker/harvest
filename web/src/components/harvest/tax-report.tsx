import { useMemo, useRef, useState, type FormEvent } from "react"
import {
  DownloadIcon,
  FileTextIcon,
  PlusIcon,
  PrinterIcon,
  XIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api, type HarvestRecord, type HistorySwap, type Move } from "@/lib/api"
import { saveCsv, toCsv } from "@/lib/csv"
import { amount, shortAddress, solscanTx, usd } from "@/lib/format"
import { isEvmAddress } from "@/lib/route"
import { BASE58_ADDRESS } from "@/lib/route"
import {
  form8949Rows,
  gainCsvRows,
  mergeEvents,
  moveEvent,
  PROFILES,
  recordSwap,
  taxEvents,
  totals,
} from "@/lib/lots"
import type { History } from "./swap-history"

const SHOWN = 200
const profile = PROFILES.us
const OWN_KEY = "harvest.ownWallets" // the user's other addresses stay in this browser, like records

type Others = {
  status: "idle" | "loading" | "done" | "error"
  wallets: { wallet: string; swaps: HistorySwap[]; stopped: boolean }[]
  moves: Move[]
  note: string | null
  error?: string
}

async function wholeYear(wallet: string, year: number) {
  const swaps: HistorySwap[] = []
  let cursor: string | null = null
  let note: string | null
  do {
    const page = await api.history(wallet, year, "usd", cursor)
    swaps.push(...page.swaps)
    cursor = page.next
    note = page.note
  } while (cursor)
  return { wallet, swaps, stopped: note != null }
}

export function TaxReport({
  wallet,
  history,
  records,
}: {
  wallet: string
  history: History
  records: HarvestRecord[]
}) {
  const { s, load, year } = history
  const ready = s.status === "done" || s.status === "stopped"
  const [own, setOwn] = useState<string[]>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem(OWN_KEY) ?? "[]") as string[]
      ).filter((w) => BASE58_ADDRESS.test(w))
    } catch {
      return []
    }
  })
  // Transfers are read from Solana's RPC, so other wallets apply to Solana wallets only (plan 016).
  const evm = isEvmAddress(wallet)
  const others = evm ? [] : own.filter((w) => w !== wallet).slice(0, 4)
  const [o, setO] = useState<Others>({
    status: "idle",
    wallets: [],
    moves: [],
    note: null,
  })
  const run = useRef(0)

  // Loads the other wallets' swaps and the moves between all of them. Runs on a click, never during render.
  async function loadOthers(list: string[]) {
    const me = ++run.current
    if (!list.length)
      return setO({ status: "idle", wallets: [], moves: [], note: null })
    setO((p) => ({ ...p, status: "loading" }))
    try {
      const [wallets, t] = await Promise.all([
        Promise.all(list.map((w) => wholeYear(w, year))),
        api.transfers([wallet, ...list], year),
      ])
      if (run.current === me)
        setO({ status: "done", wallets, moves: t.moves, note: t.note })
    } catch (e) {
      if (run.current === me)
        setO((p) => ({ ...p, status: "error", error: (e as Error).message }))
    }
  }
  function saveOwn(next: string[]) {
    setOwn(next)
    localStorage.setItem(OWN_KEY, JSON.stringify(next))
    void loadOthers(next.filter((w) => w !== wallet).slice(0, 4))
  }

  const report = useMemo(() => {
    if (!ready) return null
    // Harvests from this session that the loaded history doesn't have yet (made after it was read).
    const seen = new Set(s.swaps.map((x) => x.signature))
    const extra = records
      .filter(
        (r) => !seen.has(r.signature) && r.date_utc.startsWith(String(year))
      )
      .map(recordSwap)
    const mine = [...s.swaps, ...extra]
    const more = o.status === "done" ? o.wallets : []
    const swaps = [...mine, ...more.flatMap((w) => w.swaps)]
    const symbols = new Map(
      swaps.flatMap((x) => [
        [x.sold.mint, x.sold.symbol],
        [x.received.mint, x.received.symbol],
      ])
    )
    const events = mergeEvents(
      taxEvents(mine, true, wallet),
      ...more.map((w) => taxEvents(w.swaps, true, w.wallet)),
      (o.status === "done" ? o.moves : []).map((m) =>
        moveEvent(m, symbols.get(m.mint) ?? null)
      )
    )
    const rows = profile.match(events).reverse() // newest first
    const unknownCost = [
      ...new Set(rows.filter((r) => !r.lot).map((r) => r.symbol ?? r.mint)),
    ]
    return {
      rows,
      t: totals(rows),
      extra: extra.length,
      unknownCost,
      unpriced: swaps.filter(
        (x) => x.sold.priceUsd == null && x.received.priceUsd == null
      ).length,
      anomalous: swaps.filter((x) => x.anomalous).length,
      wallets: 1 + more.length,
      moves: o.status === "done" ? o.moves.length : 0,
      stoppedOthers: more
        .filter((w) => w.stopped)
        .map((w) => shortAddress(w.wallet)),
    }
  }, [ready, s.swaps, records, year, wallet, o])

  if (!report)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileTextIcon />
          </EmptyMedia>
          <EmptyTitle>{year} gains and losses</EmptyTitle>
          <EmptyDescription>
            Every disposal this year matched to the purchases it came from,
            using {profile.country} rules: {profile.method}, in USD, short or
            long term by holding period. Built from the wallet's swap history.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {s.status === "loading" ? (
            <div className="flex w-64 flex-col gap-1.5 text-xs text-muted-foreground">
              <Progress value={null} aria-label="Reading swap history" />
              Reading swap history…
            </div>
          ) : (
            <Button onClick={load}>
              {s.status === "error" ? "Retry" : "Build report"}
            </Button>
          )}
          {s.error && <p className="text-sm text-destructive">{s.error}</p>}
        </EmptyContent>
      </Empty>
    )

  const { rows, t } = report
  const issues = [
    report.unknownCost.length > 0 &&
      `Unknown cost for ${report.unknownCost.slice(0, 6).join(", ")}${report.unknownCost.length > 6 ? ` and ${report.unknownCost.length - 6} more` : ""}: bought before ${year} or received from outside ${report.wallets > 1 ? "these wallets" : "this wallet"}${report.wallets > 1 || evm ? "" : " (add your other wallets below if it came from one)"}. ${t.unknown} ${t.unknown === 1 ? "row has" : "rows have"} no gain until you add a cost.`,
    report.unpriced > 0 &&
      `${report.unpriced} swaps have no CoinGecko price on either side.`,
    report.anomalous > 0 &&
      `${report.anomalous} swaps have a price CoinGecko flags as anomalous. Check them on Solscan.`,
    s.status === "stopped" &&
      "The swap history was stopped before the start of the year: earlier swaps are missing.",
    s.note,
    report.stoppedOthers.length > 0 &&
      `The history of ${report.stoppedOthers.join(", ")} stopped at its cap: earlier swaps are missing.`,
    o.status === "done" && o.note,
  ].filter(Boolean) as string[]
  const notes = [
    `Method: ${profile.method}, ${profile.country}, in USD. Long-term: ${profile.longTerm}.`,
    profile.losses,
    profile.fees,
    `Sources (checked ${profile.checked}): ${profile.sources.join("; ")}`,
    ...(report.wallets > 1
      ? [
          `Wallets: ${[wallet, ...others].join(", ")}; ${report.moves} transfers between them keep their cost and date.`,
        ]
      : []),
    ...(issues.length ? [`Open issues: ${issues.join(" ")}`] : []),
  ]
  const save = (kind: string, data: Record<string, unknown>[]) =>
    saveCsv(
      `harvest-${kind}-${year}-${wallet.slice(0, 4)}.csv`,
      toCsv(data, { wallet, generatedAt: new Date().toISOString(), notes })
    )
  const signed = (v: number) => (
    <span className={v < 0 ? "text-loss" : undefined}>
      {usd(v, { signed: true })}
    </span>
  )

  return (
    <Card id="tax-report">
      <CardHeader>
        <CardTitle>Gains and losses, {year}</CardTitle>
        <CardDescription>
          {profile.country} · {profile.method} · USD ·{" "}
          {rows.length.toLocaleString("en-US")} disposals
          {report.wallets > 1 &&
            ` · ${report.wallets} wallets, ${report.moves} transfer${report.moves === 1 ? "" : "s"} between them`}
          {report.extra > 0 &&
            ` · includes ${report.extra} harvest${report.extra > 1 ? "s" : ""} from this session`}
          . Estimate, not tax advice. Check your jurisdiction.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Short-term", t.short],
            ["Long-term", t.long],
            ["Gains", t.gains],
            ["Net", t.net],
          ].map(([label, v]) => (
            <Card key={label as string} size="sm">
              <CardHeader>
                <CardDescription>{label}</CardDescription>
                <CardTitle className="text-lg tabular-nums">
                  {signed(v as number)}
                </CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{profile.losses}</p>
        {issues.length > 0 && (
          <Alert variant="warning">
            <AlertTitle>Resolve before filing</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        {!evm && (
          <OwnWallets
            wallet={wallet}
            others={others}
            state={o}
            onChange={(next) =>
              saveOwn([...own.filter((w) => !others.includes(w)), ...next])
            }
            onRetry={() => void loadOthers(others)}
          />
        )}
        <div className="print-hidden flex flex-wrap gap-2">
          <Button
            onClick={() => save("gains", gainCsvRows(rows, profile))}
            disabled={!rows.length}
          >
            <DownloadIcon data-icon="inline-start" />
            Detailed CSV
          </Button>
          <Button
            variant="outline"
            onClick={() => save("form8949", form8949Rows(rows))}
            disabled={!rows.length}
          >
            <DownloadIcon data-icon="inline-start" />
            Form 8949 CSV
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <PrinterIcon data-icon="inline-start" />
            Print
          </Button>
        </div>
        {rows.length > 0 && (
          <div className="-mx-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Sold (UTC)</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Proceeds
                  </TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Cost
                  </TableHead>
                  <TableHead className="text-right">Gain</TableHead>
                  <TableHead className="pr-5 text-right">Term</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, SHOWN).map((r, i) => (
                  <TableRow key={r.signature + i}>
                    <TableCell className="pl-5 tabular-nums">
                      <a
                        className="underline-offset-3 hover:underline"
                        href={solscanTx(r.signature)}
                        target="_blank"
                        rel="noopener"
                      >
                        {new Date(r.time * 1000).toISOString().slice(5, 10)}
                      </a>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {amount(r.amount)} {r.symbol ?? r.mint.slice(0, 4) + "…"}
                      {report.wallets > 1 && r.wallet !== wallet && (
                        <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                          {shortAddress(r.wallet)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {usd(r.proceeds)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {r.lot ? (
                        <a
                          className="underline-offset-3 hover:underline"
                          href={solscanTx(r.lot.signature)}
                          target="_blank"
                          rel="noopener"
                        >
                          {usd(r.cost)}
                        </a>
                      ) : (
                        "Unknown"
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.gain == null ? "—" : signed(r.gain)}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Badge
                        variant={r.term === "unknown" ? "warning" : "secondary"}
                      >
                        {r.term === "unknown" ? "?" : r.term}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-col items-start gap-1 text-xs text-muted-foreground">
        {rows.length > SHOWN && (
          <span>Showing the newest {SHOWN}; the CSVs have every row.</span>
        )}
        <span>
          {profile.fees} Rules checked {profile.checked} against IRS virtual
          currency FAQ Q6, Q16, Q21, Q41 and Topic 409.
        </span>
        <span>
          Data by Coingecko API · Estimate, not tax advice. Check your
          jurisdiction.
        </span>
      </CardFooter>
    </Card>
  )
}

// The user's other wallets: transfers between them keep cost and date instead of becoming unknown costs.
function OwnWallets({
  wallet,
  others,
  state,
  onChange,
  onRetry,
}: {
  wallet: string
  others: string[]
  state: Others
  onChange: (next: string[]) => void
  onRetry: () => void
}) {
  const [text, setText] = useState("")
  const value = text.trim()
  const error = !value
    ? null
    : !BASE58_ADDRESS.test(value)
      ? "Not a Solana address"
      : value === wallet || others.includes(value)
        ? "Already included"
        : others.length >= 4
          ? "Up to 4 other wallets"
          : null
  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!value || error) return
    onChange([...others, value])
    setText("")
  }
  return (
    <form onSubmit={add} className="print-hidden">
      <Field>
        <FieldLabel htmlFor="own-wallet">Your other wallets</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="own-wallet"
            placeholder="Solana address"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={!value || !!error || state.status === "loading"}
          >
            {state.status === "loading" ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PlusIcon data-icon="inline-start" />
            )}
            Add
          </Button>
        </div>
        {others.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {others.map((w) => (
              <Badge key={w} variant="secondary" className="font-mono">
                {shortAddress(w)}
                <button
                  type="button"
                  aria-label={`Remove ${w}`}
                  onClick={() => onChange(others.filter((x) => x !== w))}
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <FieldDescription>
          {error ??
            (state.status === "error" ? (
              <>
                {state.error}{" "}
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              </>
            ) : state.status === "loading" ? (
              "Reading their swaps and the transfers between your wallets…"
            ) : others.length && state.status === "idle" ? (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={onRetry}
              >
                Include {others.length} saved wallet
                {others.length > 1 ? "s" : ""}
              </Button>
            ) : (
              "Transfers between your own wallets keep their purchase cost and date. Addresses stay in this browser."
            ))}
        </FieldDescription>
      </Field>
    </form>
  )
}

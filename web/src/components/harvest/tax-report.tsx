import { useMemo } from "react"
import { DownloadIcon, FileTextIcon, PrinterIcon } from "lucide-react"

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
import { Progress } from "@/components/ui/progress"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { HarvestRecord } from "@/lib/api"
import { saveCsv, toCsv } from "@/lib/csv"
import { amount, solscanTx, usd } from "@/lib/format"
import {
  form8949Rows,
  gainCsvRows,
  PROFILES,
  recordSwap,
  taxEvents,
  totals,
} from "@/lib/lots"
import type { History } from "./swap-history"

const SHOWN = 200
const profile = PROFILES.us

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

  const report = useMemo(() => {
    if (!ready) return null
    // Harvests from this session that the loaded history doesn't have yet (made after it was read).
    const seen = new Set(s.swaps.map((x) => x.signature))
    const extra = records
      .filter(
        (r) => !seen.has(r.signature) && r.date_utc.startsWith(String(year))
      )
      .map(recordSwap)
    const swaps = [...s.swaps, ...extra]
    const rows = profile.match(taxEvents(swaps, true)).reverse() // newest first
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
    }
  }, [ready, s.swaps, records, year])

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
      `Unknown cost for ${report.unknownCost.slice(0, 6).join(", ")}${report.unknownCost.length > 6 ? ` and ${report.unknownCost.length - 6} more` : ""}: bought before ${year} or received by transfer. ${t.unknown} ${t.unknown === 1 ? "row has" : "rows have"} no gain until you add a cost.`,
    report.unpriced > 0 &&
      `${report.unpriced} swaps have no CoinGecko price on either side.`,
    report.anomalous > 0 &&
      `${report.anomalous} swaps have a price CoinGecko flags as anomalous. Check them on Solscan.`,
    s.status === "stopped" &&
      "The swap history was stopped before the start of the year: earlier swaps are missing.",
    s.note,
  ].filter(Boolean) as string[]
  const notes = [
    `Method: ${profile.method}, ${profile.country}, in USD. Long-term: ${profile.longTerm}.`,
    profile.losses,
    profile.fees,
    `Sources (checked ${profile.checked}): ${profile.sources.join("; ")}`,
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

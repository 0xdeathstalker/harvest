import { useRef, useState } from "react"
import { DownloadIcon } from "lucide-react"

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
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api, type LpMove } from "@/lib/api"
import { saveCsv, toCsv } from "@/lib/csv"
import { amount, solscanTx, usd } from "@/lib/format"

const MAX_CALLS = 40 // 50 transactions each: the newest 2,000 of the year

const value = (m: LpMove) =>
  m.tokens.every((t) => t.priceUsd != null)
    ? m.tokens.reduce((a, t) => a + t.amount * t.priceUsd!, 0)
    : null

// Liquidity adds and removes (plan 017): listed for review, never counted as gains or losses.
export function LpMoves({ wallet, year }: { wallet: string; year: number }) {
  const [moves, setMoves] = useState<LpMove[] | null>(null)
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle"
  )
  const [note, setNote] = useState<string | null>(null)
  const run = useRef(0)

  const load = async () => {
    const me = ++run.current
    setStatus("loading")
    setMoves([])
    setNote(null)
    try {
      let before: string | null = null
      let calls = 0
      do {
        const r = await api.lpMoves(wallet, year, before)
        if (run.current !== me) return
        setMoves((m) => [...(m ?? []), ...r.moves])
        before = r.next
      } while (before && ++calls < MAX_CALLS)
      if (before)
        setNote(
          `Read the newest ${(MAX_CALLS * 50).toLocaleString("en-US")} transactions of ${year}; older liquidity moves aren't listed.`
        )
      setStatus("done")
    } catch (e) {
      if (run.current !== me) return
      setNote(e instanceof Error ? e.message : String(e))
      setStatus("error")
    }
  }

  const csv = () =>
    saveCsv(
      `harvest-lp-moves-${year}-${wallet.slice(0, 6)}.csv`,
      toCsv(
        (moves ?? []).flatMap((m) =>
          m.tokens.map((t) => ({
            date_utc: new Date(m.time * 1000).toISOString(),
            signature: m.signature,
            dex: m.dex,
            kind: m.kind,
            token_symbol: t.symbol,
            token_mint: t.mint,
            amount: t.amount,
            price_usd_coingecko_1m_candle: t.priceUsd,
            value_usd: t.priceUsd == null ? null : t.amount * t.priceUsd,
            treatment: "listed for review, not counted",
          }))
        ),
        { wallet, generatedAt: new Date().toISOString() }
      )
    )

  return (
    <Card className="print-hidden">
      <CardHeader>
        <CardTitle>Liquidity moves, {year}</CardTitle>
        <CardDescription>
          Adds and removes on PumpSwap and Meteora DAMM v2, each token priced at
          the 1-minute candle before the move. Whether they're taxable depends
          on your jurisdiction, so they're listed for review and not counted
          above. Estimate, not tax advice. Check your jurisdiction.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={load}
            disabled={status === "loading"}
          >
            {status === "loading" && <Spinner data-icon="inline-start" />}
            {status === "idle"
              ? "Find liquidity moves"
              : status === "loading"
                ? "Reading transactions…"
                : "Read again"}
          </Button>
          {!!moves?.length && status !== "loading" && (
            <Button variant="outline" onClick={csv}>
              <DownloadIcon data-icon="inline-start" />
              Liquidity CSV
            </Button>
          )}
        </div>
        {note && (
          <Alert variant={status === "error" ? "destructive" : "default"}>
            <AlertDescription>{note}</AlertDescription>
          </Alert>
        )}
        {status === "done" && moves?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No liquidity moves on these DEXes this year.
          </p>
        )}
        {!!moves?.length && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date (UTC)</TableHead>
                <TableHead>Move</TableHead>
                <TableHead>Tokens</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {moves.map((m) => {
                const v = value(m)
                return (
                  <TableRow key={m.signature}>
                    <TableCell>
                      <a
                        className="underline-offset-4 hover:underline"
                        href={solscanTx(m.signature)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {new Date(m.time * 1000)
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ")}
                      </a>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {m.kind === "add" ? "Add" : "Remove"}
                      </Badge>{" "}
                      <span className="text-muted-foreground">{m.dex}</span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {m.tokens
                        .map(
                          (t) =>
                            `${amount(t.amount)} ${t.symbol ?? t.mint.slice(0, 6)}`
                        )
                        .join(" + ")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {v == null ? "No price" : usd(v)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <CardFooter className="text-xs text-muted-foreground">
        Fees earned in a pool aren't separated yet. Data by Coingecko API
      </CardFooter>
    </Card>
  )
}

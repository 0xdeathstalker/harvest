import { useState, type FormEvent } from "react"
import { DownloadIcon, ExternalLinkIcon, FileTextIcon, PlusIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { fetchRecord, type HarvestRecord } from "@/lib/api"
import { toCsv } from "@/lib/csv"
import { amount, money, recordMoney, solscanTx, usd } from "@/lib/format"
import { useCurrency } from "@/lib/currency"
import { useIsMobile } from "@/lib/use-is-mobile"
import { TokenAvatar } from "./token-avatar"

const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/

export function downloadCsv(records: HarvestRecord[]) {
  const wallet = records[0].wallet
  const csv = toCsv(records, { wallet, generatedAt: new Date().toISOString() })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  a.download = `harvest-${wallet.slice(0, 4)}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

function AddPastSwap({ wallet, onRecord }: { wallet: string; onRecord: (r: HarvestRecord) => void }) {
  const { fx } = useCurrency()
  const [sig, setSig] = useState("")
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const valid = SIGNATURE.test(sig.trim())
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setState({ busy: true })
    try {
      onRecord(await fetchRecord(sig.trim(), wallet, fx.code))
      setSig("")
      setState({ busy: false })
    } catch (err) {
      setState({ busy: false, error: (err as Error).message })
    }
  }
  return (
    <form onSubmit={submit}>
      <Field data-invalid={state.error ? true : undefined}>
        <FieldLabel htmlFor="past-sig">Add a past swap</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="past-sig"
            className="font-mono text-xs"
            placeholder="Transaction signature"
            autoComplete="off"
            spellCheck={false}
            value={sig}
            onChange={(e) => setSig(e.target.value)}
            aria-invalid={state.error ? true : undefined}
          />
          <Button type="submit" variant="secondary" disabled={!valid || state.busy}>
            {state.busy ? <Spinner data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
            Add
          </Button>
        </div>
        <FieldDescription>{state.error ?? "A swap from this wallet made outside Harvest or before a page reload."}</FieldDescription>
      </Field>
    </form>
  )
}

export function HarvestLog({
  wallet,
  records,
  onRecord,
  onDownloaded,
}: {
  wallet: string
  records: HarvestRecord[]
  onRecord: (r: HarvestRecord) => void
  onDownloaded: () => void
}) {
  // One currency with rates for every row: total in it. Otherwise (currency changed mid-session) in USD.
  const cur = records[0]?.currency
  const oneCurrency = records.every((r) => r.currency === cur && r.fx_rate_usd_to_currency != null)
  const total = records.reduce((s, r) => s + ((oneCurrency ? r.realised_pnl_in_currency : r.realised_pnl_usd) ?? 0), 0)
  const totalText = oneCurrency && cur ? money(total, { code: cur, perUsd: 1 }, { signed: true }) : usd(total, { signed: true })
  const missing = records.some((r) => r.realised_pnl_usd == null)
  const isMobile = useIsMobile()
  const download = (
    <Button
      disabled={!records.length}
      className={isMobile ? "w-full" : undefined}
      onClick={() => {
        downloadCsv(records)
        onDownloaded()
      }}
    >
      <DownloadIcon data-icon="inline-start" />
      Download CSV
    </Button>
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle>Harvest log</CardTitle>
        <CardDescription>
          Amounts actually swapped onchain, priced with CoinGecko in the minute before each swap. Cost basis is CoinGecko's
          average buy price.
        </CardDescription>
        {!isMobile && <CardAction>{download}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isMobile && download}
        {records.length === 0 ? (
          <Empty className="border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon />
              </EmptyMedia>
              <EmptyTitle>No harvests yet</EmptyTitle>
              <EmptyDescription>Each confirmed harvest adds a record here, ready to download as CSV.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="-mx-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Date (UTC)</TableHead>
                  <TableHead>Sold</TableHead>
                  <TableHead className="hidden md:table-cell">Received</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Proceeds</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Cost basis</TableHead>
                  <TableHead className="text-right">Realised</TableHead>
                  <TableHead className="pr-5"><span className="sr-only">Transaction</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.signature}>
                    <TableCell className="pl-5 tabular-nums">{r.date_utc.slice(0, 16).replace("T", " ")}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <TokenAvatar symbol={r.sold_symbol} className="size-6" />
                        <span className="tabular-nums">{amount(r.sold_amount)} {r.sold_symbol}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex items-center gap-2">
                        <TokenAvatar symbol={r.received_symbol} className="size-6" />
                        <span className="tabular-nums">{amount(r.received_amount)} {r.received_symbol}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{recordMoney(r, r.proceeds_usd)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{recordMoney(r, r.cost_basis_usd)}</TableCell>
                    <TableCell className={r.realised_pnl_usd != null && r.realised_pnl_usd < 0 ? "text-right font-medium text-loss tabular-nums" : "text-right font-medium tabular-nums"}>
                      {recordMoney(r, r.realised_pnl_usd, { signed: true })}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button variant="ghost" size="icon-sm" render={<a href={solscanTx(r.signature)} target="_blank" rel="noopener" aria-label="View on Solscan" />} nativeButton={false}>
                        <ExternalLinkIcon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="pl-5" colSpan={5}>Total realised (estimate, not tax advice)</TableCell>
                  <TableCell className={total < 0 ? "text-right font-semibold text-loss tabular-nums" : "text-right font-semibold tabular-nums"}>
                    {totalText}
                  </TableCell>
                  <TableCell className="pr-5" />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
        {missing && (
          <Alert variant="warning">
            <AlertDescription>
              Some records have no CoinGecko price within an hour before the swap, so their realised PnL is left empty rather
              than guessed. See the notes column in the CSV.
            </AlertDescription>
          </Alert>
        )}
        <AddPastSwap wallet={wallet} onRecord={onRecord} />
      </CardContent>
      <CardFooter className="text-xs text-muted-foreground">Data by Coingecko API · Records stay in this browser tab until downloaded</CardFooter>
    </Card>
  )
}

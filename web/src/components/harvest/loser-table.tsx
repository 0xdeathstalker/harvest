import { Fragment, useState } from "react"
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  InfoIcon,
  RefreshCwIcon,
  SearchIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { api, type Loser, type Twin, type TwinsResponse } from "@/lib/api"
import {
  amount,
  compactAmount,
  correlationLabel,
  networkName,
  pct,
} from "@/lib/format"
import { useMoney } from "@/lib/currency"
import { useIsMobile } from "@/lib/use-is-mobile"
import { TokenAvatar } from "./token-avatar"

const TOP = 6

type TwinState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "done"; data: TwinsResponse }

// network: the loser's chain. Swaps are built with Jupiter, which is Solana-only; EVM harvesting needs its own plan (016 phase 4).
function TwinCard({
  twin,
  primary,
  network,
  onHarvest,
}: {
  twin: Twin
  primary: boolean
  network: string
  onHarvest: () => void
}) {
  return (
    <Card size="sm" className="bg-background">
      <CardHeader>
        <div className="flex items-center gap-3">
          <TokenAvatar symbol={twin.coinId} />
          <div className="min-w-0">
            <CardTitle className="truncate">{twin.coinId}</CardTitle>
            <CardDescription>CoinGecko id</CardDescription>
          </div>
        </div>
        <CardAction>
          <Badge variant="outline">{twin.poolTraders24h} traders in 24h</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-sm">
          <span>{correlationLabel(twin.correlation)}</span>
          <span className="text-muted-foreground tabular-nums">
            r = {twin.correlation.toFixed(3)}
          </span>
        </div>
        <Progress
          value={Math.max(0, twin.correlation) * 100}
          aria-label="Correlation"
        />
        <span className="text-xs text-muted-foreground">
          {twin.days} days of overlapping prices
        </span>
      </CardContent>
      <CardFooter>
        {network === "solana" ? (
          <Button
            className="w-full"
            variant={primary ? "default" : "outline"}
            onClick={onHarvest}
          >
            Harvest into {twin.coinId}
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        ) : (
          <Button className="w-full" variant="outline" disabled>
            Harvesting on {networkName(network)} comes later
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

function TwinPanel({
  loser,
  state,
  onRetry,
  onHarvest,
}: {
  loser: Loser
  state: TwinState
  onRetry: () => void
  onHarvest: (t: Twin) => void
}) {
  const isMobile = useIsMobile()
  return (
    <Card className="bg-muted/30">
      <CardHeader>
        <CardTitle>Twins for {loser.symbol}</CardTitle>
        <CardDescription>
          Tokens in the same CoinGecko categories whose daily returns moved with{" "}
          {loser.symbol} over the last 30 days.
        </CardDescription>
        {!isMobile &&
          state.status === "done" &&
          state.data.categories.length > 0 && (
            <CardAction className="flex gap-1.5">
              {state.data.categories.map((c) => (
                <Badge key={c} variant="outline">
                  {c}
                </Badge>
              ))}
            </CardAction>
          )}
      </CardHeader>
      <CardContent>
        {state.status === "loading" && (
          <div className="flex flex-col gap-3" aria-busy="true">
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-44 rounded-2xl" />
              <Skeleton className="h-44 rounded-2xl" />
            </div>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-3.5" />
              Ranking candidates by 30-day return correlation…
            </p>
          </div>
        )}
        {state.status === "error" && (
          <Alert variant="destructive">
            <AlertTitle>Could not load twins</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              {state.error}
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCwIcon data-icon="inline-start" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {state.status === "done" && state.data.twins.length === 0 && (
          <Alert>
            <InfoIcon />
            <AlertTitle>
              No twin passed the checks for {loser.symbol}
            </AlertTitle>
            <AlertDescription>
              {state.data.note ??
                "Candidates need at least 14 days of overlapping prices and 50 traders in 24h on their top pool."}
            </AlertDescription>
          </Alert>
        )}
        {state.status === "done" && state.data.twins.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {state.data.twins.map((t, i) => (
              <TwinCard
                key={t.mint}
                twin={t}
                primary={i === 0}
                network={loser.network}
                onHarvest={() => onHarvest(t)}
              />
            ))}
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <InfoIcon className="size-3.5 shrink-0" />
          Correlation is an estimate from daily returns on each token's
          most-traded pool. Past co-movement does not guarantee future
          co-movement.
        </span>
        <span>Data by Coingecko API</span>
      </CardFooter>
    </Card>
  )
}

export function LoserTable({
  losers,
  onHarvest,
}: {
  losers: Loser[]
  onHarvest: (loser: Loser, twin: Twin) => void
}) {
  const { money: usd, price } = useMoney()
  const [open, setOpen] = useState<string | null>(null)
  const [twins, setTwins] = useState<Record<string, TwinState>>({})
  const [filter, setFilter] = useState("")
  const [showAll, setShowAll] = useState(false)
  const isMobile = useIsMobile()

  // One token can sit on several chains (plan 016): rows and twins are keyed by network and address.
  const keyOf = (l: Loser) => l.network + " " + l.mint
  const multiChain = losers.some((l) => l.network !== losers[0]?.network)
  const loadTwins = (l: Loser) => {
    const k = keyOf(l)
    setTwins((s) => ({ ...s, [k]: { status: "loading" } }))
    api
      .twins(l.mint, l.coinId, l.network)
      .then((data) =>
        setTwins((s) => ({ ...s, [k]: { status: "done", data } }))
      )
      .catch((e: Error) =>
        setTwins((s) => ({ ...s, [k]: { status: "error", error: e.message } }))
      )
  }

  const toggle = (l: Loser) => {
    const k = keyOf(l)
    if (open === k) return setOpen(null)
    setOpen(k)
    if (!twins[k] || twins[k].status === "error") loadTwins(l)
  }

  const q = filter.trim().toLowerCase()
  const matching = q
    ? losers.filter((l) => `${l.symbol} ${l.name}`.toLowerCase().includes(q))
    : losers
  const shown = showAll || q ? matching : matching.slice(0, TOP)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Positions at a loss</CardTitle>
        <CardDescription>
          Sorted by unrealised loss. Stablecoins and positions under $0.10 are
          excluded.
        </CardDescription>
        {!isMobile && (
          <CardAction>
            <InputGroup className="w-56">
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
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Token</TableHead>
              <TableHead className="hidden text-right lg:table-cell">
                Balance
              </TableHead>
              <TableHead className="hidden text-right md:table-cell">
                Value
              </TableHead>
              <TableHead className="hidden text-right lg:table-cell">
                Avg buy → now
              </TableHead>
              <TableHead className="text-right">Loss</TableHead>
              <TableHead className="pr-5">
                <span className="sr-only">Twins</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((l) => {
              const key = keyOf(l)
              const isOpen = open === key
              const change = l.avgBuyUsd
                ? (l.priceUsd / l.avgBuyUsd - 1) * 100
                : null
              return (
                <Fragment key={key}>
                  <TableRow data-state={isOpen ? "selected" : undefined}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-3">
                        <TokenAvatar symbol={l.symbol} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium">
                            {l.symbol}
                            {(multiChain || l.network !== "solana") && (
                              <Badge variant="outline">
                                {networkName(l.network)}
                              </Badge>
                            )}
                          </div>
                          <div className="hidden max-w-48 truncate text-xs text-muted-foreground sm:block">
                            {l.name}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell
                      className="hidden text-right tabular-nums lg:table-cell"
                      title={amount(l.balance)}
                    >
                      {compactAmount(l.balance)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {usd(l.valueUsd)}
                    </TableCell>
                    <TableCell className="hidden text-right text-muted-foreground tabular-nums lg:table-cell">
                      <div>
                        {price(l.avgBuyUsd)} → {price(l.priceUsd)}
                      </div>
                      <div className="text-xs text-loss">{pct(change)}</div>
                    </TableCell>
                    <TableCell className="text-right font-medium text-loss tabular-nums">
                      <div className="flex flex-col items-end gap-0.5">
                        {usd(l.lossUsd)}
                        {l.basisPartial && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Badge
                                  variant="warning"
                                  render={<button type="button" />}
                                />
                              }
                            >
                              Partial basis
                            </TooltipTrigger>
                            <TooltipContent className="max-w-64">
                              Part of this balance was transferred in;
                              CoinGecko's average buy may not reflect its cost.
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button
                        variant={isOpen ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => toggle(l)}
                        aria-expanded={isOpen}
                      >
                        <span className="sr-only sm:not-sr-only">
                          {isOpen ? "Hide twins" : "Find twin"}
                        </span>
                        {isOpen ? (
                          <ChevronUpIcon data-icon="inline-end" />
                        ) : (
                          <ChevronDownIcon data-icon="inline-end" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={6}
                        className="px-3 pb-4 whitespace-normal sm:px-5"
                      >
                        <TwinPanel
                          loser={l}
                          state={twins[key] ?? { status: "loading" }}
                          onRetry={() => loadTwins(l)}
                          onHarvest={(t) => onHarvest(l, t)}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="flex justify-between border-t text-xs text-muted-foreground">
        <span>
          Showing {shown.length} of {losers.length} · Data by Coingecko API
        </span>
        {!q && losers.length > TOP && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAll((s) => !s)}
          >
            {showAll ? "Show fewer" : `Show all ${losers.length}`}
            {showAll ? (
              <ChevronUpIcon data-icon="inline-end" />
            ) : (
              <ChevronDownIcon data-icon="inline-end" />
            )}
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

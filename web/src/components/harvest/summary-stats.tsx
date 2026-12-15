import { useState } from "react"
import { CalendarIcon } from "lucide-react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import type { LosersResponse } from "@/lib/api"
import { daysLeftInYear } from "@/lib/format"
import { useMoney } from "@/lib/currency"
import { cn } from "@/lib/utils"

function Stat({ label, value, className, children }: { label: React.ReactNode; value: string; className?: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">{label}</CardDescription>
        <CardTitle className={cn("text-2xl font-semibold tracking-tight whitespace-nowrap tabular-nums", className)}>
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="mt-auto flex flex-col gap-1 text-xs text-muted-foreground">{children}</CardContent>
    </Card>
  )
}

export function SummaryStats({ data, rate, onRate }: { data: LosersResponse; rate: number; onRate: (r: number) => void }) {
  // Plain text, not type="number": no scroll-wheel changes, and clearing it leaves it empty instead of 0.
  const [rateText, setRateText] = useState(String(rate))
  const changeRate = (raw: string) => {
    const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 2)
    const text = digits && Number(digits) > 60 ? "60" : digits
    setRateText(text)
    onRate(text ? Number(text) : 0)
  }
  const { money: usd, fx } = useMoney()
  const loss = data.harvestableLossUsd // negative
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <Stat label="Harvestable loss" value={usd(loss)} className="text-loss sm:text-3xl">
        Held balance × (price − avg buy), {data.losers.length} positions · avg buy per CoinGecko
        {fx.code !== "usd" && (
          <span>
            Converted at 1 USD = {fx.perUsd.toLocaleString("en-US", { maximumSignificantDigits: 6 })} {fx.code.toUpperCase()} · CoinGecko, implied by BTC prices
          </span>
        )}
      </Stat>
      <Stat label="Estimated tax saved" value={rateText ? usd(Math.abs(loss) * (rate / 100)) : "—"}>
        <div className="flex items-center gap-2">
          At
          <InputGroup className="h-7 w-20">
            <InputGroupInput
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              autoComplete="off"
              aria-label="Tax rate in percent"
              className="tabular-nums"
              value={rateText}
              onChange={(e) => changeRate(e.target.value)}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>%</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          tax rate
        </div>
        <span>Estimate, not tax advice</span>
      </Stat>
      <Stat label="Realised PnL (all-time)" value={usd(data.realizedPnlUsd, { signed: true })} className={data.realizedPnlUsd >= 0 ? "text-gain" : "text-loss"}>
        {data.realizedPartial > 0
          ? `Excludes stablecoins, and sales of transferred-in tokens (${data.realizedPartial} ${data.realizedPartial === 1 ? "token" : "tokens"})`
          : "Excludes stablecoins · CoinGecko average prices"}
      </Stat>
      <Stat label={<><CalendarIcon className="size-3.5" />Tax year closes</>} value={`${daysLeftInYear()} days`}>
        31 Dec {new Date().getFullYear()}
      </Stat>
    </div>
  )
}

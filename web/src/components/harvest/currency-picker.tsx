import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCurrency } from "@/lib/currency"

// Display currency for live amounts. Hidden until CoinGecko's rates load; amounts stay in USD until then.
export function CurrencyPicker() {
  const { fx, currencies, setCode } = useCurrency()
  if (!currencies.length) return null
  const items = Object.fromEntries(currencies.map((c) => [c.code, c.code.toUpperCase()]))
  return (
    <Select value={fx.code} items={items} onValueChange={(v) => v && setCode(v as string)}>
      <SelectTrigger size="sm" aria-label="Display currency" className="tabular-nums">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} className="max-h-80 min-w-72">
        {currencies.map((c) => (
          <SelectItem key={c.code} value={c.code}>
            <span className="w-9 font-medium">{c.code.toUpperCase()}</span>
            <span className="truncate text-muted-foreground">{c.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

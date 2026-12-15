import { createContext, useContext, useEffect, useMemo, useState } from "react"

import { api, type Currency } from "@/lib/api"
import { money, price, USD, type Fx } from "@/lib/format"

const KEY = "harvest.currency"
type Ctx = { fx: Fx; currencies: Currency[]; setCode: (code: string) => void }
const CurrencyContext = createContext<Ctx>({ fx: USD, currencies: [], setCode: () => {} })

// Live rates load once per visit. Until they arrive, or if they fail, amounts stay in USD.
export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currencies, setCurrencies] = useState<Currency[]>([])
  const [code, setCodeState] = useState(() => localStorage.getItem(KEY) ?? "usd")
  useEffect(() => {
    api.fx().then((r) => setCurrencies(r.currencies), (e) => console.warn("Exchange rates unavailable:", e.message))
  }, [])
  const value = useMemo<Ctx>(() => {
    const c = currencies.find((x) => x.code === code)
    return {
      fx: c ? { code: c.code, perUsd: c.perUsd } : USD,
      currencies,
      setCode: (next) => {
        localStorage.setItem(KEY, next)
        setCodeState(next)
      },
    }
  }, [currencies, code])
  return <CurrencyContext value={value}>{children}</CurrencyContext>
}

export const useCurrency = () => useContext(CurrencyContext)

// Formatters bound to the chosen currency, for amounts that are live (balances, losses, quotes).
export function useMoney() {
  const { fx } = useCurrency()
  return useMemo(
    () => ({ fx, money: (v: number | null | undefined, opts?: { signed?: boolean }) => money(v, fx, opts), price: (v: number | null | undefined) => price(v, fx) }),
    [fx]
  )
}

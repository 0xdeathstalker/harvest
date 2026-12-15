import { MoonIcon, SproutIcon, SunIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { linkTo } from "@/lib/route"
import { CurrencyPicker } from "./currency-picker"
import { WalletButton } from "./wallet-button"

// evm: an EVM wallet is on screen; Harvest reads it but swaps only on Solana (plan 016).
export function AppHeader({ evm = false }: { evm?: boolean }) {
  const { theme, setTheme } = useTheme()
  const dark = theme !== "light"
  return (
    <header className="border-b">
      <div className="mx-auto flex h-15 max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <a {...linkTo("/")} className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <SproutIcon className="size-4" />
          </span>
          Harvest
        </a>
        <Badge variant="secondary" className="hidden sm:inline-flex">
          <span className="size-1.5 rounded-full bg-gain" />
          {evm ? "EVM chains · read-only" : "Solana mainnet"}
        </Badge>
        <div className="flex-1" />
        <CurrencyPicker />
        <Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? <SunIcon /> : <MoonIcon />}
        </Button>
        <WalletButton />
      </div>
    </header>
  )
}

export function AppFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-4 py-5 text-xs text-muted-foreground sm:px-6">
        <span>Estimate, not tax advice. Check your jurisdiction.</span>
        <span>
          Data by{" "}
          <a className="underline underline-offset-3 hover:text-foreground" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
            Coingecko API
          </a>
        </span>
        <span>Swaps routed by Jupiter and signed only in your wallet</span>
      </div>
    </footer>
  )
}

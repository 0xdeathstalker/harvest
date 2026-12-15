import { useState, type FormEvent } from "react"
import { useWallet } from "@solana/wallet-adapter-react"
import { CalendarIcon, ShieldCheckIcon, WalletIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { daysLeftInYear, shortAddress } from "@/lib/format"
import { isWalletAddress } from "@/lib/route"
import { WalletButton } from "./wallet-button"

const HOW = [
  ["Find losses", "Held balance priced against your CoinGecko average buy."],
  ["Pick a twin", "Similar tokens ranked by 30-day return correlation."],
  [
    "Harvest and record",
    "One Jupiter swap signed in your wallet, then a CSV record.",
  ],
]

export function ConnectHero({
  onAnalyse,
  initial = "",
}: {
  onAnalyse: (wallet: string) => void
  initial?: string
}) {
  const [wallet, setWallet] = useState(initial)
  const connected = useWallet().publicKey?.toBase58()
  const invalid = wallet.length > 0 && !isWalletAddress(wallet.trim())
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (isWalletAddress(wallet.trim())) onAnalyse(wallet.trim())
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-7 pt-8 text-center sm:pt-14">
      <Badge variant="outline">
        <CalendarIcon data-icon="inline-start" />
        Tax year {new Date().getFullYear()} closes in {daysLeftInYear()} days
      </Badge>
      <h1
        tabIndex={-1}
        className="text-3xl font-semibold tracking-tight text-balance outline-none sm:text-5xl"
      >
        Harvest your Solana losses before 31 December.
      </h1>
      <p className="max-w-xl text-base text-pretty text-muted-foreground">
        Find positions sitting at a loss, sell them into a closely correlated
        token so you keep your exposure, and download a record for your tax
        return.
      </p>

      <Card className="w-full text-left">
        <CardContent>
          <form onSubmit={submit}>
            <FieldGroup>
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor="wallet">Wallet address</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="wallet"
                    className="font-mono text-xs sm:text-sm"
                    placeholder="Paste a Solana or EVM (0x…) address"
                    autoComplete="off"
                    spellCheck={false}
                    value={wallet}
                    aria-invalid={invalid || undefined}
                    onChange={(e) => setWallet(e.target.value)}
                  />
                  <Button
                    type="submit"
                    disabled={!isWalletAddress(wallet.trim())}
                  >
                    Analyse
                  </Button>
                </div>
                {invalid && (
                  <FieldDescription>
                    That doesn't look like a Solana or EVM address.
                  </FieldDescription>
                )}
              </Field>
              <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                or
              </FieldSeparator>
              <div className="flex flex-col items-stretch [&>button]:w-full">
                {connected ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => onAnalyse(connected)}
                  >
                    <WalletIcon data-icon="inline-start" />
                    Analyse {shortAddress(connected)}
                  </Button>
                ) : (
                  <WalletButton size="lg" />
                )}
              </div>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheckIcon className="size-4 shrink-0" />
                Analysing is read-only. Nothing is signed until you approve a
                swap in your wallet.
              </p>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="grid w-full gap-4 text-left sm:grid-cols-3">
        {HOW.map(([title, text], i) => (
          <Card key={title} size="sm">
            <CardHeader>
              <span className="flex size-5.5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <CardTitle className="mt-2">{title}</CardTitle>
              <CardDescription>{text}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  )
}

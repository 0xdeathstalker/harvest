import { useState } from "react"
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base"
import { useWallet } from "@solana/wallet-adapter-react"
import { ChevronDownIcon, CopyIcon, LogOutIcon, WalletIcon } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { shortAddress } from "@/lib/format"

// Wallet picker built from shadcn Dialog on top of the wallet adapter hooks (Wallet Standard
// wallets such as Phantom, Solflare and Backpack are detected automatically).
export function WalletPickerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { wallets, select } = useWallet()
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed)
  const pick = (name: WalletName) => {
    select(name) // autoConnect in the provider connects once the wallet is selected
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Connect a wallet</DialogTitle>
          <DialogDescription>
            Only needed to sign a harvest. You can analyse any address read-only.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {installed.map((w) => (
            <Button key={w.adapter.name} variant="outline" size="lg" className="h-12 justify-start" onClick={() => pick(w.adapter.name)}>
              <Avatar shape="square" className="size-6">
                <AvatarImage src={w.adapter.icon} alt="" />
                <AvatarFallback>{w.adapter.name[0]}</AvatarFallback>
              </Avatar>
              {w.adapter.name}
              <span className="ml-auto text-xs text-muted-foreground">Detected</span>
            </Button>
          ))}
          {!installed.length &&
            ["Phantom", "Solflare", "Backpack"].map((name) => (
              <div key={name} className="flex h-12 items-center gap-3 rounded-xl border px-3 text-sm">
                <Avatar shape="square" className="size-6">
                  <AvatarFallback>{name[0]}</AvatarFallback>
                </Avatar>
                {name}
                <span className="ml-auto text-xs text-muted-foreground">Not detected</span>
              </div>
            ))}
          {!installed.length && (
            <p className="text-xs text-muted-foreground">Install a Solana wallet extension to sign harvests.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function WalletButton({ size = "default" }: { size?: "default" | "lg" }) {
  const { publicKey, wallet, disconnect, connecting } = useWallet()
  const [open, setOpen] = useState(false)

  if (!publicKey) {
    return (
      <>
        <Button size={size} onClick={() => setOpen(true)} disabled={connecting}>
          <WalletIcon data-icon="inline-start" />
          {connecting ? "Connecting…" : <>Connect<span className="hidden sm:inline"> wallet</span></>}
        </Button>
        <WalletPickerDialog open={open} onOpenChange={setOpen} />
      </>
    )
  }

  const address = publicKey.toBase58()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline"/>} className="pl-1 has-data-[icon=inline-end]:pr-2">
        <Avatar className="size-5">
          <AvatarImage src={wallet?.adapter.icon} alt="" />
          <AvatarFallback>{wallet?.adapter.name[0] ?? "W"}</AvatarFallback>
        </Avatar>
        <span className="font-mono text-xs">{shortAddress(address)}</span>
        <ChevronDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => navigator.clipboard.writeText(address)}>
            <CopyIcon />
            Copy address
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => disconnect()}>
            <LogOutIcon />
            Disconnect
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { WalletProvider } from "@solana/wallet-adapter-react"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { CurrencyProvider } from "@/lib/currency"

// wallets={[]}: Wallet Standard wallets (Phantom, Solflare, Backpack, ...) are detected automatically.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="dark">
      <WalletProvider wallets={[]} autoConnect>
        <TooltipProvider>
          <Toaster>
            <CurrencyProvider>
              <App />
            </CurrencyProvider>
          </Toaster>
        </TooltipProvider>
      </WalletProvider>
    </ThemeProvider>
  </StrictMode>
)

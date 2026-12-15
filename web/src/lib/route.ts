import { useSyncExternalStore, type MouseEvent } from "react"

// The URL decides which wallet is on screen: "/" is the landing page, "/w/<address>" a wallet.
// Two routes, so the History API is enough and no router library is needed (plan 009).

export const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
// EVM wallets are read-only (plan 016). ponytail: no EIP-55 checksum check, which would need keccak; CoinGecko rejects unknown addresses.
export const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/
export const isEvmAddress = (a: string) => EVM_ADDRESS.test(a)
export const isWalletAddress = (a: string) =>
  BASE58_ADDRESS.test(a) || EVM_ADDRESS.test(a)

export type Route =
  { page: "landing"; badAddress?: string } | { page: "wallet"; address: string }

// Pure: anything that isn't a wallet page is the landing page. A malformed address is kept so the form can show it.
export function parseRoute(pathname: string): Route {
  const raw = pathname.match(/^\/w\/([^/]+)\/?$/)?.[1]
  if (!raw) return { page: "landing" }
  let address = raw
  try {
    address = decodeURIComponent(raw)
  } catch {
    // malformed escape such as "%E0": show it as typed
  }
  return isWalletAddress(address)
    ? { page: "wallet", address }
    : { page: "landing", badAddress: address }
}

export const walletPath = (address: string) => `/w/${address}`

const NAVIGATE = "harvest:navigate" // pushState and replaceState don't fire popstate

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange)
  window.addEventListener(NAVIGATE, onChange)
  return () => {
    window.removeEventListener("popstate", onChange)
    window.removeEventListener(NAVIGATE, onChange)
  }
}

// While set, the app stays on this history entry (a swap is being signed or confirmed).
let held: { path: string; state: unknown } | null = null

// Registered before React subscribes, so a Back during a swap is undone before the drawer can unmount.
if (typeof window !== "undefined")
  window.addEventListener("popstate", (e) => {
    if (!held) return
    e.stopImmediatePropagation()
    window.history.pushState(null, "", held.path)
  })

// Keeps the current page on screen until the returned function is called: Back is undone and closing the tab asks first.
// The entry's state is taken out meanwhile, so reloading anyway can't reopen the drawer with a live Sign button.
export function holdPage(): () => void {
  const mine = {
    path: window.location.pathname,
    state: window.history.state as unknown,
  }
  const warn = (e: BeforeUnloadEvent) => e.preventDefault()
  held = mine
  window.history.replaceState(null, "", mine.path)
  window.addEventListener("beforeunload", warn)
  return () => {
    held = null
    window.history.replaceState(mine.state, "", mine.path)
    window.removeEventListener("beforeunload", warn)
  }
}

export const usePathname = () =>
  useSyncExternalStore(subscribe, () => held?.path ?? window.location.pathname)

// State stored with the current history entry. It survives Back, Forward and refresh.
export const useHistoryState = (): unknown =>
  useSyncExternalStore(subscribe, () =>
    held ? held.state : window.history.state
  )

// Passing state adds an entry even on the same path: that's how the harvest drawer gets its own Back step.
export function navigate(
  path: string,
  { replace = false, state = null }: { replace?: boolean; state?: unknown } = {}
) {
  if (held) return
  const samePage = path === window.location.pathname
  window.history[
    replace || (samePage && !state) ? "replaceState" : "pushState"
  ](state, "", path)
  window.dispatchEvent(new Event(NAVIGATE))
  if (!samePage) window.scrollTo(0, 0)
}

// Props for an in-app <a>: normal clicks stay in the app, ctrl/middle clicks still open a new tab.
export const linkTo = (path: string) => ({
  href: path,
  onClick: (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return
    e.preventDefault()
    navigate(path)
  },
})

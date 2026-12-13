import { useSyncExternalStore, type MouseEvent } from "react"

// The URL decides which wallet is on screen: "/" is the landing page, "/w/<address>" a wallet.
// Two routes, so the History API is enough and no router library is needed (plan 009).

export const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export type Route = { page: "landing"; badAddress?: string } | { page: "wallet"; address: string }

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
  return BASE58_ADDRESS.test(address) ? { page: "wallet", address } : { page: "landing", badAddress: address }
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

export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname)

export function navigate(path: string, { replace = false } = {}) {
  const samePage = path === window.location.pathname
  window.history[replace || samePage ? "replaceState" : "pushState"](null, "", path)
  window.dispatchEvent(new Event(NAVIGATE))
  if (!samePage) window.scrollTo(0, 0)
}

// Props for an in-app <a>: normal clicks stay in the app, ctrl/middle clicks still open a new tab.
export const linkTo = (path: string) => ({
  href: path,
  onClick: (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(path)
  },
})

import { useSyncExternalStore } from "react"

const QUERY = "(max-width: 639px)"

export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY)
      m.addEventListener("change", cb)
      return () => m.removeEventListener("change", cb)
    },
    () => window.matchMedia(QUERY).matches
  )
}

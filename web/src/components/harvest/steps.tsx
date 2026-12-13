import { CheckIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const STEPS = ["Wallet", "Losses and twins", "Harvest"]

export function Steps({ current }: { current: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm text-muted-foreground" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
          {i > 0 && <span className="h-px w-6 bg-border sm:w-8" />}
          <span
            className={cn(
              "flex size-5.5 items-center justify-center rounded-full border text-[11px] font-semibold",
              i < current && "border-primary bg-primary text-primary-foreground",
              i === current && "border-foreground text-foreground"
            )}
          >
            {i < current ? <CheckIcon className="size-3" /> : i + 1}
          </span>
          <span className={cn("hidden sm:inline", i === current && "font-medium text-foreground")}>{label}</span>
        </li>
      ))}
    </ol>
  )
}

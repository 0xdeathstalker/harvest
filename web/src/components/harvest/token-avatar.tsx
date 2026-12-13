import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

export function TokenAvatar({ symbol, className }: { symbol: string; className?: string }) {
  return (
    <Avatar className={cn("size-8", className)}>
      <AvatarFallback className="text-[10px] font-semibold">{initials(symbol)}</AvatarFallback>
    </Avatar>
  )
}

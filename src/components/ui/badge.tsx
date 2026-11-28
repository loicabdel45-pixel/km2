import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  tone = "neutral",
  children,
}: {
  className?: string;
  tone?: "neutral" | "session" | "buy" | "sell" | "fib" | "muted";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium tracking-wide",
        tone === "neutral" && "bg-surface-2 text-fg border border-border",
        tone === "session" && "bg-session-soft text-accent",
        tone === "buy" && "bg-buy/15 text-buy",
        tone === "sell" && "bg-sell/15 text-sell",
        tone === "fib" && "bg-fib/15 text-fib",
        tone === "muted" && "bg-surface text-muted border border-border",
        className,
      )}
    >
      {children}
    </span>
  );
}

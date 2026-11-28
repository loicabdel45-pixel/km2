import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getNewsTake } from "@/lib/news/get-news";
import type { NewsTake } from "@/lib/news/calendar";
import type { PairId } from "@/lib/market/pairs";
import { cn } from "@/lib/utils";

function countdown(minutes: number): string {
  if (minutes > 24 * 60) return `J+${Math.round(minutes / 1440)}`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
  if (minutes > 0) return `${minutes} min`;
  if (minutes >= -5) return "EN COURS";
  return `il y a ${Math.abs(minutes)} min`;
}

export function NewsStrip({ pair, take }: { pair: PairId; take?: NewsTake | null }) {
  const [live, setLive] = useState<NewsTake | null>(take ?? null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getNewsTake({ data: { pair } })
        .then((n) => {
          if (!cancelled) setLive(n);
        })
        .catch(() => {
          if (!cancelled) setLive(null);
        });
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pair]);

  const news = live ?? take;
  if (!news) return null;

  const tone =
    news.blackout ? "session" : news.pairBias === "buy" ? "buy" : news.pairBias === "sell" ? "sell" : "fib";
  const action = news.blackout
    ? "PAUSE"
    : news.pairBias === "buy"
      ? "BUY"
      : news.pairBias === "sell"
        ? "SELL"
        : "WATCH";

  return (
    <Link
      to="/analyse"
      className={cn(
        "flex min-h-12 items-start gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-3 transition-colors duration-150 hover:border-border-strong sm:items-center sm:px-4",
      )}
    >
      <Newspaper className="mt-0.5 size-4 shrink-0 text-accent sm:mt-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={tone}>{action}</Badge>
          <span className="text-sm font-medium">{news.title}</span>
          <span className="font-mono text-xs tabular-nums text-faint">
            {news.currency} · {countdown(news.minutesTo)}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted">{news.note}</p>
      </div>
    </Link>
  );
}

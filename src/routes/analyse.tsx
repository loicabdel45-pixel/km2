import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Newspaper, Send } from "lucide-react";
import { toast } from "sonner";
import { SettingsBar } from "@/components/settings-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";
import { getCalendar, type CalendarPayload } from "@/lib/news/get-news";
import { formatEventStamp, type CalendarItem } from "@/lib/news/calendar";
import { dispatchRobotTelegram } from "@/lib/telegram/dispatch";
import { runRobot } from "@/lib/robot/run";
import { useMarket } from "@/lib/use-market";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/analyse")({ component: AnnoncesPage });

type Filter = "pair" | "high" | "all";

function countdown(minutes: number): string {
  if (minutes > 24 * 60) return `dans ${Math.round(minutes / 1440)} j`;
  if (minutes >= 60) return `dans ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  if (minutes > 0) return `dans ${minutes} min`;
  if (minutes >= -5) return "en cours";
  if (minutes > -60) return `il y a ${Math.abs(minutes)} min`;
  return `il y a ${Math.round(Math.abs(minutes) / 60)} h`;
}

function dayLabel(unix: number): string {
  const d = new Date((unix + 3600) * 1000);
  return d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

function dayKey(unix: number): string {
  return new Date((unix + 3600) * 1000).toISOString().slice(0, 10);
}

function AnnoncesPage() {
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const config = useAppStore((s) => s.config);
  const setPair = useAppStore((s) => s.setPair);
  const setTimeframe = useAppStore((s) => s.setTimeframe);
  const setPivot = useAppStore((s) => s.setPivot);
  const setSession = useAppStore((s) => s.setSession);
  const telegram = useAppStore((s) => s.telegram);
  const robot = useAppStore((s) => s.robot);
  const { candles, pack } = useMarket(pair, config, timeframe);
  const [packCal, setPackCal] = useState<CalendarPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("high");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getCalendar({ data: { pair } });
        if (!cancelled) setPackCal(data);
      } catch {
        if (!cancelled) setPackCal(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pair]);

  const rows = useMemo(() => {
    const list = packCal?.events ?? [];
    if (filter === "pair") return list.filter((e) => e.relevant);
    if (filter === "high") return list.filter((e) => e.impact === "high");
    return list;
  }, [packCal, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const e of rows) {
      const k = dayKey(e.time);
      const arr = map.get(k) ?? [];
      arr.push(e);
      map.set(k, arr);
    }
    return [...map.entries()];
  }, [rows]);

  const hero =
    rows.find((e) => e.blackout) ??
    rows.find((e) => e.relevant && e.impact === "high" && e.minutesTo >= -30) ??
    rows.find((e) => e.impact === "high" && e.minutesTo >= 0) ??
    rows.find((e) => e.title === packCal?.take?.title) ??
    rows[0];

  const pushNews = async () => {
    if (!hero || !candles.length) {
      toast.error("Pas encore de bougies pour cadrer le signal.");
      return;
    }
    if (!telegram.enabled || !telegram.token.trim() || !telegram.chatId.trim()) {
      toast.error("Configure Telegram dans Alertes d'abord.");
      return;
    }
    setBusy(true);
    try {
      const report = runRobot(candles, config, pair, timeframe, packCal?.take ?? null, "ict", {
        newsMode: robot.newsMode,
      });
      const res = await dispatchRobotTelegram({
        report,
        token: telegram.token,
        chatId: telegram.chatId,
        sessionStart: config.sessionStart,
        sessionEnd: config.sessionEnd,
      });
      if (res.ok) toast.success("Annonce poussée sur Telegram.");
      else toast.error(res.error);
    } finally {
      setBusy(false);
    }
  };

  const take = packCal?.take;

  return (
    <main className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">Calendrier économique</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">Annonces</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            NFP, CPI, FOMC, BCE, BoE, BoJ — tout ce qui peut bouger la paire. Le robot pause 20 min
            avant un high-impact, puis trade la réaction (hawkish / dovish) avec SMC.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={packCal?.source === "live" ? "buy" : "muted"}>
            {packCal?.source === "live" ? "Flux live" : "Calendrier canon"}
          </Badge>
          <Badge tone="session">{pair}</Badge>
        </div>
      </section>

      <SettingsBar
        pair={pair}
        timeframe={timeframe}
        pivot={config.pivotLeft}
        sessionStart={config.sessionStart}
        sessionEnd={config.sessionEnd}
        source={pack?.source}
        onPair={setPair}
        onTimeframe={setTimeframe}
        onPivot={setPivot}
        onSession={setSession}
      />

      {hero ? (
        <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-[var(--shadow-panel)] sm:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Newspaper className="size-4 text-accent" />
            <h2 className="text-sm font-medium">Prochain print</h2>
            <Badge
              tone={
                hero.blackout
                  ? "session"
                  : hero.pairBias === "buy"
                    ? "buy"
                    : hero.pairBias === "sell"
                      ? "sell"
                      : "fib"
              }
            >
              {hero.blackout
                ? "PAUSE"
                : hero.pairBias === "buy"
                  ? "BUY"
                  : hero.pairBias === "sell"
                    ? "SELL"
                    : hero.surprise === "pending"
                      ? "WATCH"
                      : "INLINE"}
            </Badge>
            <Badge tone={hero.impact === "high" ? "sell" : "muted"}>{hero.impact}</Badge>
          </div>
          <p className="text-xl font-medium tracking-tight">{hero.title}</p>
          <p className="mt-1 font-mono text-xs tabular-nums text-faint">
            {hero.currency} · {formatEventStamp(hero.time)} GMT+1 · {countdown(hero.minutesTo)}
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-faint">Précédent</dt>
              <dd className="mt-1 font-mono tabular-nums">{hero.previous ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-faint">Consensus</dt>
              <dd className="mt-1 font-mono tabular-nums">{hero.forecast ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-faint">Réel</dt>
              <dd className="mt-1 font-mono tabular-nums">{hero.actual ?? "en attente"}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            {take?.note ??
              (hero.blackout
                ? "Pas d'entrée dans le print. On attend la clôture et un CHOCH."
                : hero.pairBias === "buy"
                  ? `Biais long ${pair} — devise ${hero.currency} renforcée.`
                  : hero.pairBias === "sell"
                    ? `Biais short ${pair} — devise ${hero.currency} affaiblie.`
                    : "On trade la structure SMC, pas le chiffre.")}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => void pushNews()}>
              <Send />
              Pousser sur Telegram
            </Button>
            <Link
              to="/robot"
              className="inline-flex h-11 items-center rounded-[var(--radius-md)] border border-border px-4 text-sm text-muted hover:text-fg"
            >
              Voir le robot
            </Link>
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["pair", "Paire"],
            ["high", "High impact"],
            ["all", "Toutes"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={cn(
              "h-11 rounded-full border px-4 text-sm",
              filter === id
                ? "border-accent bg-session-soft text-fg"
                : "border-border text-muted hover:text-fg",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !packCal ? (
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-16 text-center text-sm text-muted">
          Chargement du calendrier…
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-16 text-center text-sm text-muted">
          Aucune annonce sur cette fenêtre. Change de paire ou passe sur « Toutes ».
        </div>
      ) : (
        groups.map(([key, items]) => (
          <section key={key} className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
            <div className="border-b border-border px-4 py-3 text-sm font-medium capitalize text-muted">
              {dayLabel(items[0]!.time)}
            </div>
            <ul>
              {items.map((e) => (
                <li
                  key={e.id}
                  className={cn(
                    "flex flex-col gap-2 border-b border-border px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between",
                    e.blackout && "bg-session-soft",
                    !e.relevant && "opacity-70",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs tabular-nums text-faint">
                        {formatEventStamp(e.time).split(" ")[1]}
                      </span>
                      <span className="text-xs font-medium text-accent">{e.currency}</span>
                      <span className="text-sm">{e.title}</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-faint">
                      Préc. {e.previous ?? "—"} · Cons. {e.forecast ?? "—"} · Réel {e.actual ?? "—"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={e.impact === "high" ? "sell" : e.impact === "medium" ? "fib" : "muted"}>
                      {e.impact}
                    </Badge>
                    {e.blackout ? <Badge tone="session">PAUSE</Badge> : null}
                    {e.pairBias === "buy" ? <Badge tone="buy">BUY</Badge> : null}
                    {e.pairBias === "sell" ? <Badge tone="sell">SELL</Badge> : null}
                    {e.relevant && e.pairBias === "neutral" && e.surprise === "pending" ? (
                      <Badge tone="muted">WATCH</Badge>
                    ) : null}
                    <span className="font-mono text-[11px] tabular-nums text-faint">
                      {countdown(e.minutesTo)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}

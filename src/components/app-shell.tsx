import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Activity, Bell, BookOpen, Bot, CandlestickChart, LineChart, Newspaper } from "lucide-react";
import { SessionClock } from "@/components/session-clock";
import { TelegramArm, TelegramWatchHost } from "@/components/telegram-arm";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Terminal", short: "Term.", icon: CandlestickChart },
  { to: "/robot", label: "Robot", short: "Robot", icon: Bot },
  { to: "/backtest", label: "Backtest", short: "Test", icon: LineChart },
  { to: "/analyse", label: "Annonces", short: "News", icon: Newspaper },
  { to: "/alertes", label: "Alertes", short: "Push", icon: Bell },
  { to: "/journal", label: "Journal", short: "Carnet", icon: BookOpen },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const start = useAppStore((s) => s.config.sessionStart);
  const end = useAppStore((s) => s.config.sessionEnd);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <TelegramWatchHost />
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-[var(--radius-sm)] bg-surface-2 ring-1 ring-border">
              <Activity className="size-4 text-accent" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-medium uppercase tracking-[0.22em] text-muted">
                ICT · 6 oct
              </span>
              <span className="block font-medium leading-none tracking-tight">ICT</span>
            </span>
          </Link>
          <nav className="hidden items-center gap-1 xl:flex">
            {NAV.map((item) => {
              const active = pathname === item.to;
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-sm transition-colors duration-150",
                    active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg",
                  )}
                >
                  <Icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <TelegramArm />
            <SessionClock start={start} end={end} />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-4 pb-20 sm:px-6 sm:py-6 xl:pb-6">{children}</div>

      <nav className="sticky bottom-0 z-30 border-t border-border bg-bg/95 backdrop-blur-md xl:hidden">
        <div className="grid grid-cols-6">
          {NAV.map((item) => {
            const active = pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 text-[10px]",
                  active ? "text-fg" : "text-muted",
                )}
              >
                <Icon className="size-4" />
                {item.short}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

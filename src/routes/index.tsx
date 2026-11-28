import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SmcChart } from "@/components/chart/smc-chart";
import { ConfluencePanel } from "@/components/confluence-panel";
import { InstitutionPanel } from "@/components/institution-panel";
import { SettingsBar } from "@/components/settings-bar";
import { NewsStrip } from "@/components/news-strip";
import { SendTelegramButton } from "@/components/send-telegram-button";
import { CopyMt5Button } from "@/components/mt5-ticket";
import { Badge } from "@/components/ui/badge";
import { useMarket } from "@/lib/use-market";
import { useAppStore } from "@/lib/store";
import { formatStamp } from "@/lib/smc/time";
import { formatPrice } from "@/lib/market/pairs";
import type { Setup } from "@/lib/smc/types";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const config = useAppStore((s) => s.config);
  const setPair = useAppStore((s) => s.setPair);
  const setTimeframe = useAppStore((s) => s.setTimeframe);
  const setPivot = useAppStore((s) => s.setPivot);
  const setSession = useAppStore((s) => s.setSession);
  const addJournal = useAppStore((s) => s.addJournal);
  const { candles, analysis, triple, stats, loading, error, info, pack } = useMarket(pair, config, timeframe);
  const [chartH, setChartH] = useState(440);

  useEffect(() => {
    const sync = () => setChartH(window.innerWidth < 720 ? 300 : 480);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  const lastA = triple.setups[triple.setups.length - 1] ?? null;
  const currentSetup = lastA;
  const lastPrice = candles.length ? candles[candles.length - 1]!.close : undefined;

  const logSetup = (s: Setup) => {
    addJournal({
      pair,
      side: s.side,
      grade: s.grade,
      time: s.time,
      entry: s.entry,
      sl: s.sl,
      tp: s.tp,
      note: s.reasons.join(" · "),
      result: "open",
    });
    toast.success("Setup ajouté au journal");
  };

  return (
    <main className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">Or · BTC · GBPUSD</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">
            Trois accords. Pas plus.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Support / résistance, SMC et ICT. L’ordre part seulement quand les trois
            disent la même chose. Le reste des filtres a été retiré.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="fib">S/R</Badge>
          <Badge tone="session">SMC</Badge>
          <Badge tone="buy">ICT</Badge>
          <Badge tone="buy">{triple.setups.length} signaux</Badge>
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

      <NewsStrip pair={pair} />

      {pack?.warning ? (
        <div className="rounded-[var(--radius-md)] border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          {pack.warning}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-[var(--radius-md)] border border-sell/30 bg-sell/10 px-4 py-3 text-sm text-sell">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-4">
          {loading && candles.length === 0 ? (
            <div
              className="flex items-center justify-center rounded-[var(--radius-lg)] border border-border bg-surface text-sm text-muted"
              style={{ height: chartH }}
            >
              Chargement des bougies {timeframe}…
            </div>
          ) : (
            <SmcChart candles={candles} analysis={analysis} pair={info} timeframe={timeframe} height={chartH} />
          )}

          <InstitutionPanel candles={candles} analysis={analysis} pair={info} timeframe={timeframe} />

          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["A+++", String(stats.total)],
              ["Winrate", stats.total ? `${stats.winrate.toFixed(0)}%` : "—"],
              ["Net R", stats.total ? stats.netR.toFixed(1) : "—"],
              ["PF", stats.total ? stats.profitFactor.toFixed(2) : "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3">
                <div className="text-[11px] uppercase tracking-[0.14em] text-faint">{k}</div>
                <div className="mt-1 font-mono text-xl tabular-nums">{v}</div>
              </div>
            ))}
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border bg-surface">
            <div className="border-b border-border px-4 py-3 text-sm font-medium text-muted">
              Signaux S/R · SMC · ICT sur {info.label}
            </div>
            <ul className="max-h-64 overflow-auto">
              {triple.setups.length === 0 ? (
                <li className="px-4 py-6 text-sm text-muted">
                  Aucun accord des trois sur cette série.
                </li>
              ) : (
                [...triple.setups]
                  .sort((a, b) => b.time - a.time)
                  .slice(0, 14)
                  .map((s) => (
                  <li
                    key={`${s.time}-${s.side}-${s.grade}`}
                    className="flex flex-col gap-2 border-b border-border px-4 py-2.5 last:border-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-sm">
                        <span className={s.side === "buy" ? "text-buy" : "text-sell"}>
                          {s.side === "buy" ? "BUY" : "SELL"}
                        </span>{" "}
                        <span className="text-muted">{formatStamp(s.time)}</span>
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-faint">
                        {formatPrice(s.entry, info.digits)} · SL {formatPrice(s.sl, info.digits)} · TP{" "}
                        {formatPrice(s.tp, info.digits)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <CopyMt5Button pair={pair} setup={s} timeframe={timeframe} lastPrice={lastPrice} />
                      <SendTelegramButton pair={pair} setup={s} label="TG" />
                      <button
                        type="button"
                        className="h-11 rounded-[var(--radius-sm)] px-3 text-xs text-muted hover:text-fg"
                        onClick={() => logSetup(s)}
                      >
                        Journal
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>

        <ConfluencePanel
          triple={triple}
          current={analysis.current}
          lastSetup={currentSetup}
          pair={info}
          onLog={logSetup}
          lastPrice={lastPrice}
        />
      </div>
    </main>
  );
}

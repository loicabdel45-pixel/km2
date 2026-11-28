import { createFileRoute } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SettingsBar } from "@/components/settings-bar";
import { Badge } from "@/components/ui/badge";
import { useMarket } from "@/lib/use-market";
import { useAppStore } from "@/lib/store";
import { formatStamp } from "@/lib/smc/time";
import { formatPrice } from "@/lib/market/pairs";

export const Route = createFileRoute("/backtest")({ component: BacktestPage });

function Stat({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3">
      <div className="text-[11px] uppercase tracking-[0.14em] text-faint">{k}</div>
      <div className="mt-1 font-mono text-2xl tabular-nums tracking-tight">{v}</div>
      {sub ? <div className="mt-1 text-[11px] text-muted">{sub}</div> : null}
    </div>
  );
}

function BacktestPage() {
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const config = useAppStore((s) => s.config);
  const setPair = useAppStore((s) => s.setPair);
  const setTimeframe = useAppStore((s) => s.setTimeframe);
  const setPivot = useAppStore((s) => s.setPivot);
  const setSession = useAppStore((s) => s.setSession);
  const { stats, loading, info, pack, candles, analysis } = useMarket(pair, config, timeframe);

  const equity = stats.equity.map((e) => ({
    t: formatStamp(e.time),
    r: Number(e.r.toFixed(2)),
  }));

  return (
    <main className="flex flex-col gap-5">
      <section>
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted">Backtesteur ICT</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">
          Combien de A+++ sur {info.label} ?
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Uniquement ICT : sweep de liquidité, CHOCH, retour FVG/OB, premium/discount 50%. Entrée
          à la clôture, SL prioritaire, time-stop 48 barres. 24h/24.
        </p>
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

      {loading && candles.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-16 text-center text-sm text-muted">
          Calcul du backtest…
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat k="Trades A+++" v={String(stats.total)} sub={`${stats.wins}W / ${stats.losses}L / ${stats.timeouts}T`} />
            <Stat k="Winrate" v={stats.total ? `${stats.winrate.toFixed(1)}%` : "—"} />
            <Stat k="Espérance" v={stats.total ? `${stats.expectancyR.toFixed(2)} R` : "—"} sub={`Net ${stats.netR.toFixed(1)} R`} />
            <Stat
              k="Drawdown"
              v={stats.total ? `${stats.maxDrawdownR.toFixed(1)} R` : "—"}
              sub={`PF ${stats.profitFactor.toFixed(2)}`}
            />
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-muted">Entonnoir ICT</h2>
            <ul className="flex flex-col gap-2">
              {[
                ["Bougies", analysis.funnel.bars],
                ["+ sweep liquidité", analysis.funnel.sweep],
                ["+ CHOCH", analysis.funnel.choch],
                ["+ FVG / OB", analysis.funnel.poi],
                ["+ A+++", analysis.funnel.a3],
              ].map(([label, n], i, arr) => {
                const max = Math.max(1, analysis.funnel.bars);
                const w = Math.max(4, (Number(n) / max) * 100);
                return (
                  <li key={String(label)} className="flex items-center gap-3">
                    <div className="w-44 shrink-0 text-xs text-muted">{label}</div>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${w}%`, opacity: 0.35 + (i / arr.length) * 0.65 }}
                      />
                    </div>
                    <div className="w-10 text-right font-mono text-xs tabular-nums">{n}</div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[12px] text-muted">
              A++ (CHOCH sans POI encore) : {analysis.funnel.a2}. L’A+++ est rare par design.
            </p>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted">Courbe d'équité (R)</h2>
              <Badge tone="muted">1R = distance entrée → SL</Badge>
            </div>
            <div className="h-56">
              {equity.length < 2 ? (
                <div className="flex h-full items-center justify-center text-sm text-muted">
                  Pas assez de trades clos pour tracer une courbe.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={equity} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#9eb4d4" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#9eb4d4" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(232,234,237,0.06)" vertical={false} />
                    <XAxis dataKey="t" tick={{ fill: "#8b909a", fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fill: "#8b909a", fontSize: 11 }} width={36} />
                    <Tooltip
                      contentStyle={{
                        background: "#171a20",
                        border: "1px solid rgba(232,234,237,0.12)",
                        borderRadius: 8,
                        color: "#e8eaed",
                      }}
                    />
                    <Area type="monotone" dataKey="r" stroke="#9eb4d4" fill="url(#eq)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
            <div className="border-b border-border px-4 py-3 text-sm font-medium text-muted">Détail des trades</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-[11px] uppercase tracking-[0.12em] text-faint">
                  <tr className="border-b border-border">
                    <th className="px-4 py-2 font-medium">Heure</th>
                    <th className="px-4 py-2 font-medium">Sens</th>
                    <th className="px-4 py-2 font-medium">Entrée</th>
                    <th className="px-4 py-2 font-medium">SL</th>
                    <th className="px-4 py-2 font-medium">TP</th>
                    <th className="px-4 py-2 font-medium">Résultat</th>
                    <th className="px-4 py-2 font-medium">R</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.trades.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted">
                        Zéro A+++ sur cette fenêtre — le filtre ICT (sweep + CHOCH + zone) fait son travail.
                      </td>
                    </tr>
                  ) : (
                    [...stats.trades].reverse().map((t) => (
                      <tr key={`${t.time}-${t.side}`} className="border-b border-border last:border-0">
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{formatStamp(t.time)}</td>
                        <td className={t.side === "buy" ? "px-4 py-2.5 text-buy" : "px-4 py-2.5 text-sell"}>
                          {t.side.toUpperCase()}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                          {formatPrice(t.entry, info.digits)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                          {formatPrice(t.sl, info.digits)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                          {formatPrice(t.tp, info.digits)}
                        </td>
                        <td className="px-4 py-2.5 text-xs uppercase tracking-wide text-muted">{t.result}</td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{t.rMultiple.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

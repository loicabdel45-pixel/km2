import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Bot, Send } from "lucide-react";
import { toast } from "sonner";
import { SettingsBar } from "@/components/settings-bar";
import { NewsStrip } from "@/components/news-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyMt5Button, Mt5TicketCard } from "@/components/mt5-ticket";
import { useMarket } from "@/lib/use-market";
import { useAppStore } from "@/lib/store";
import { getPair } from "@/lib/market/pairs";
import { getTimeframe, mtfLadder } from "@/lib/market/timeframes";
import { runRobot } from "@/lib/robot/run";
import { fetchMtfPacks } from "@/lib/robot/load-mtf";
import type { CandlePacks } from "@/lib/robot/mtf";
import type { NewsMode, RobotKind, Vote } from "@/lib/robot/types";
import { killzoneLabel } from "@/lib/smc/ict";
import { formatStamp } from "@/lib/smc/time";
import { getNewsTake } from "@/lib/news/get-news";
import { dispatchRobotTelegram } from "@/lib/telegram/dispatch";
import { APP_UPDATE } from "@/lib/app-update";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/robot")({ component: RobotPage });

const KIND_LABEL: Record<RobotKind, string> = {
  trade: "TRADE",
  prep: "PREP",
  idle: "VEILLE",
  news: "NEWS",
  halt: "HALT",
  close: "CLOSE",
};

function kindTone(kind: RobotKind | undefined) {
  if (kind === "trade") return "buy" as const;
  if (kind === "prep") return "fib" as const;
  if (kind === "halt") return "sell" as const;
  if (kind === "news") return "session" as const;
  return "muted" as const;
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border px-3 py-3",
        ok ? "border-buy/40 bg-buy/10" : "border-border",
      )}
    >
      <div className="text-[11px] uppercase tracking-[0.12em] text-faint">{label}</div>
      <div className={cn("mt-1 text-sm font-medium", ok ? "text-buy" : "text-muted")}>{ok ? "OK" : "—"}</div>
    </div>
  );
}

function TfVote({ name, vote, role }: { name: string; vote?: Vote; role: string }) {
  const v = vote ?? "flat";
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border px-3 py-3",
        v === "buy" ? "border-buy/40 bg-buy/10" : v === "sell" ? "border-sell/40 bg-sell/10" : "border-border",
      )}
    >
      <div className="text-[11px] uppercase tracking-[0.12em] text-faint">{name}</div>
      <div className={cn("mt-1 text-sm font-medium", v === "buy" ? "text-buy" : v === "sell" ? "text-sell" : "text-muted")}>
        {v === "buy" ? "BUY" : v === "sell" ? "SELL" : "FLAT"}
      </div>
      <p className="mt-1 text-[11px] text-faint">{role}</p>
    </div>
  );
}

function RobotPage() {
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const config = useAppStore((s) => s.config);
  const setPair = useAppStore((s) => s.setPair);
  const setTimeframe = useAppStore((s) => s.setTimeframe);
  const setPivot = useAppStore((s) => s.setPivot);
  const setSession = useAppStore((s) => s.setSession);
  const robot = useAppStore((s) => s.robot);
  const patchRobot = useAppStore((s) => s.patchRobot);
  const pushReport = useAppStore((s) => s.pushReport);
  const telegram = useAppStore((s) => s.telegram);
  const { candles, loading, error, info, pack } = useMarket(pair, config, timeframe);
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState(robot.lastReport?.news ?? null);
  const [packs, setPacks] = useState<CandlePacks>({});
  const tf = getTimeframe(timeframe);
  const ladder = mtfLadder(timeframe);

  useEffect(() => {
    let cancelled = false;
    getNewsTake({ data: { pair } })
      .then((n) => {
        if (!cancelled) setNews(n);
      })
      .catch(() => {
        if (!cancelled) setNews(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pair]);

  useEffect(() => {
    let cancelled = false;
    const pull = async (fresh: boolean) => {
      const next = await fetchMtfPacks(pair, timeframe, fresh, true);
      if (!cancelled) setPacks(next);
    };
    void pull(false);
    const id = window.setInterval(() => void pull(true), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [pair, timeframe]);

  const live = useMemo(() => {
    if (!candles.length && !Object.keys(packs).length) return robot.lastReport;
    return runRobot(candles, config, pair, timeframe, news, "ict", {
      newsMode: robot.newsMode,
      packs: Object.keys(packs).length ? packs : undefined,
    });
  }, [candles, packs, config, pair, timeframe, news, robot.lastReport, robot.newsMode]);

  const lastPrice = candles.length ? candles[candles.length - 1]!.close : live?.lastPrice;
  const armedTg =
    telegram.enabled && telegram.token.trim().length > 0 && telegram.chatId.trim().length > 0;

  const scanNow = async (send: boolean) => {
    setBusy(true);
    try {
      const [nextNews, nextPacks] = await Promise.all([
        getNewsTake({ data: { pair } }).catch(() => null),
        fetchMtfPacks(pair, timeframe, true, true),
      ]);
      setNews(nextNews);
      setPacks(nextPacks);
      const primary = nextPacks[timeframe] ?? candles;
      const report = runRobot(primary, config, pair, timeframe, nextNews, "ict", {
        newsMode: robot.newsMode,
        packs: nextPacks,
      });
      if (robot.autoTf && report.mtf?.entry && report.kind === "trade") {
        setTimeframe(report.mtf.entry);
      }
      let sent = false;
      if (send) {
        if (!armedTg) toast.error("Configure Telegram dans Alertes d'abord.");
        else {
          const res = await dispatchRobotTelegram({
            report,
            token: telegram.token,
            chatId: telegram.chatId,
            sessionStart: config.sessionStart,
            sessionEnd: config.sessionEnd,
          });
          sent = res.ok;
          if (res.ok) toast.success(report.setup ? "Ticket MT5 raffiné envoyé." : "Rapport envoyé.");
          else toast.error(res.error);
        }
      }
      pushReport({ ...report, sent });
    } finally {
      setBusy(false);
    }
  };

  const tickets = useMemo(() => {
    const rows = [];
    const seen = new Set<string>();
    if (live?.setup && (live.kind === "trade" || live.kind === "prep")) {
      rows.push(live);
      seen.add(live.pair);
    }
    for (const r of robot.log) {
      if (!r.setup) continue;
      if (r.kind !== "trade" && r.kind !== "prep") continue;
      if (seen.has(r.pair)) continue;
      seen.add(r.pair);
      rows.push(r);
    }
    return rows;
  }, [live, robot.log]);

  const setNewsMode = (newsMode: NewsMode) => patchRobot({ newsMode });
  const others = tickets.filter((r) => r.pair !== pair);
  const v = live?.votes;
  const mtf = live?.mtf;

  return (
    <main className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">Robot ICT</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">PD Array · après manipulation</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Mise à jour {APP_UPDATE.date} : {APP_UPDATE.note}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={robot.enabled ? "buy" : "muted"}>{robot.enabled ? "Robot ON" : "Robot OFF"}</Badge>
          <Badge tone={armedTg && robot.autoSend ? "session" : "muted"}>
            {armedTg && robot.autoSend ? "Push 24h" : "Push off"}
          </Badge>
          <Badge tone="fib">H4→M15</Badge>
          <Badge tone="session">{APP_UPDATE.date}</Badge>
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

      <NewsStrip pair={pair} take={news} />

      <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-[var(--shadow-panel)] sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">Position live · MT5</h2>
          <Badge tone={tickets.length ? "buy" : "muted"}>
            {tickets.length ? `${tickets.length} ticket${tickets.length > 1 ? "s" : ""}` : "En scan"}
          </Badge>
        </div>
        {live?.setup && (live.kind === "trade" || live.kind === "prep") ? (
          <Mt5TicketCard
            pair={pair}
            setup={live.setup}
            timeframe={live.timeframe}
            live
            lastPrice={lastPrice}
          />
        ) : (
          <p className="text-sm text-muted">
            Pas d’ordre tant que le support/résistance, le SMC et l’ICT ne disent pas la même chose. Or, BTC, GBPUSD.
          </p>
        )}
        {others.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-xs uppercase tracking-[0.14em] text-faint">Autres paires</p>
            {others.map((r) =>
              r.setup ? (
                <Mt5TicketCard
                  key={`${r.pair}-${r.setup.time}-${r.setup.side}`}
                  pair={r.pair}
                  setup={r.setup}
                  timeframe={r.timeframe}
                  compact
                  lastPrice={r.lastPrice}
                />
              ) : null,
            )}
          </div>
        ) : null}
      </section>

      <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] uppercase tracking-[0.14em] text-faint">Alignement PD Array</div>
          <Badge
            tone={
              live?.ict.killzone === "silver"
                ? "buy"
                : live?.ict.killzone === "off" || live?.ict.killzone === "asia"
                  ? "muted"
                  : "session"
            }
          >
            {live ? killzoneLabel(live.ict.killzone) : "Killzone"}
          </Badge>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {(mtf?.board?.length
            ? mtf.board
            : [
                { tf: "D1" as const, side: mtf?.biasSide },
                { tf: "H4" as const, side: mtf?.biasSide },
                { tf: "H1" as const, side: mtf?.structureSide },
                { tf: "M15" as const, side: mtf?.entrySide },
                { tf: "M5" as const, side: mtf?.entrySide },
              ]
          ).map((row) => (
            <TfVote
              key={row.tf}
              name={row.tf}
              vote={row.side}
              role={
                row.tf === mtf?.bias
                  ? "Niveau clé"
                  : row.tf === mtf?.entry
                    ? "Entrée"
                    : row.tf === "D1"
                      ? "→ H1"
                      : row.tf === "H4"
                        ? "→ M15"
                        : row.tf === "H1"
                          ? "→ M5"
                          : row.tf === "M15"
                            ? "→ M1"
                            : "Contexte"
              }
            />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Check ok={Boolean(live?.pd?.inPd)} label="PD Array" />
          <Check ok={live?.pd?.amd === "distribution"} label="Après manip." />
          <Check ok={Boolean(live?.pd?.bodyClose) && !live?.pd?.wickTrap} label="Corps" />
          <Check ok={Boolean(live?.pd?.ifvg)} label="Retrace" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          {(
            [
              ["Daily", "H1"],
              ["H4", "M15"],
              ["H1", "M5"],
              ["M15", "M1"],
            ] as const
          ).map(([bias, entry]) => {
            const on = live?.pd?.label === `${bias === "Daily" ? "Daily" : bias} → ${entry}`;
            return (
              <div
                key={bias}
                className={cn(
                  "rounded-[var(--radius-md)] border px-3 py-2",
                  on ? "border-buy/40 bg-buy/10 text-fg" : "border-border text-muted",
                )}
              >
                <span className="text-faint">{bias}</span>
                <span className="mx-1 text-faint">→</span>
                <span className="font-medium">{entry}</span>
              </div>
            );
          })}
        </div>
        {v?.rejected.length ? (
          <ul className="mt-3 space-y-1">
            {v.rejected.slice(0, 3).map((r) => (
              <li key={r} className="text-xs text-faint">
                {r}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-muted">
            {live?.kind === "trade"
              ? "Ticket prêt à copier dans MT5 — entrée après la manipulation, TP sur la prochaine liquidité."
              : live?.pd?.wickTrap
                ? "Mèche sans clôture : prise de liquidité. On ne prend pas la continuation."
                : "Pas d’ordre. Il faut l’accord du support/résistance, du SMC et de l’ICT."}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["avoid", "Éviter les news"],
              ["breakout", "Breakout news"],
              ["ignore", "Ignorer le calendrier"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setNewsMode(mode)}
              className={cn(
                "h-11 rounded-full border px-4 text-sm",
                robot.newsMode === mode
                  ? "border-accent bg-session-soft text-fg"
                  : "border-border text-muted hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div className="rounded-[var(--radius-md)] border border-sell/30 bg-sell/10 px-4 py-3 text-sm text-sell">
          {error}
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-[var(--shadow-panel)] sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <Bot className="size-4 text-accent" />
              <h2 className="text-sm font-medium">Pilotage</h2>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={robot.enabled ? "buy" : "primary"}
                  onClick={() => {
                    const next = !robot.enabled;
                    patchRobot({ enabled: next, autoSend: true, offSession: true, strategy: "ict", autoTf: true });
                    if (next && telegram.token.trim() && telegram.chatId.trim()) {
                      useAppStore.getState().patchTelegram({ enabled: true, lastError: null });
                    }
                    toast.success(
                      next
                        ? "Robot armé — D1/H4/H1/M15/M5 lus avant chaque ordre."
                        : "Robot stoppé.",
                    );
                  }}
                >
                  <Bot />
                  {robot.enabled ? "Armé — cliquer pour couper" : "Armer le robot"}
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => void scanNow(false)}>
                  {busy ? "Analyse…" : loading ? "Chargement…" : "Analyser maintenant"}
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => void scanNow(true)}>
                  <Send />
                  Envoyer ce ticket
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => patchRobot({ autoSend: !robot.autoSend })}
                  className={cn(
                    "h-11 rounded-full border px-4 text-sm",
                    robot.autoSend
                      ? "border-buy/40 bg-buy/10 text-buy"
                      : "border-border text-muted hover:text-fg",
                  )}
                >
                  {robot.autoSend ? "Push Telegram 24h ON" : "Push Telegram OFF"}
                </button>
                <span className="inline-flex h-11 items-center rounded-full border border-accent bg-session-soft px-4 text-sm text-fg">
                    AUTO D1 H4 H1 M15 M5
                </span>
              </div>
              {!armedTg ? (
                <p className="text-xs text-muted">
                  Pour le push hors ligne, ouvre{" "}
                  <Link to="/alertes" className="text-accent underline-offset-2 hover:underline">
                    Alertes
                  </Link>{" "}
                  et colle le token : une fois verrouillé, ça envoie même si tu n'es pas connecté.
                </p>
              ) : (
                <p className="text-xs text-muted">
                  Scan ~18s. Ticket Telegram seulement si D1/H4/H1 et LTF collent. Un HTF
                  contre = pas d’ordre.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-muted">Dernière analyse</h2>
              <Badge tone={kindTone(live?.kind)}>{live ? KIND_LABEL[live.kind] : "—"}</Badge>
            </div>
            {live ? (
              <div>
                <p className="text-lg font-medium tracking-tight">{live.headline}</p>
                <p className="mt-1 font-mono text-xs tabular-nums text-faint">
                  {info.label} · {live.timeframe} · ICT · {killzoneLabel(live.ict.killzone)}
                </p>
                <ul className="mt-4 space-y-2">
                  {live.bullets.map((b) => (
                    <li key={b} className="border-b border-border py-2 text-sm last:border-0">
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-muted">En attente de bougies {tf.label}…</p>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-muted">État</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Moteur</dt>
                <dd>ICT · toutes UT</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Échelle</dt>
                <dd className="tabular-nums">
                  {ladder.bias} / {ladder.structure} / {ladder.entry}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Killzone</dt>
                <dd>{live ? killzoneLabel(live.ict.killzone) : "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Biais</dt>
                <dd>
                  {live?.ict.bias === "bull" ? "Haussier" : live?.ict.bias === "bear" ? "Baissier" : "Range"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Dernier scan</dt>
                <dd className="font-mono tabular-nums">
                  {robot.lastScanAt
                    ? new Date(robot.lastScanAt).toLocaleTimeString("fr-FR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border bg-surface">
            <div className="border-b border-border px-4 py-3 text-sm font-medium text-muted">Journal robot</div>
            {robot.log.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">Vide. Arme le robot ou lance une analyse.</p>
            ) : (
              <ul className="max-h-96 overflow-auto">
                {robot.log.map((row) => {
                  const p = getPair(row.pair);
                  return (
                    <li key={row.id} className="border-b border-border px-4 py-2.5 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={
                            row.kind === "trade"
                              ? "text-buy"
                              : row.kind === "prep"
                                ? "text-fib"
                                : "text-muted"
                          }
                        >
                          {KIND_LABEL[row.kind]}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-faint">
                          {row.mtf ? `${row.mtf.bias}→${row.mtf.entry}` : row.timeframe} ·{" "}
                          {formatStamp(Math.floor(row.at / 1000))}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {p.label} · {row.headline}
                        {row.sent ? " · envoyé" : ""}
                      </p>
                      {row.setup ? (
                        <div className="mt-2">
                          <CopyMt5Button
                            pair={row.pair}
                            setup={row.setup}
                            timeframe={row.timeframe}
                            lastPrice={row.pair === pair ? lastPrice : row.lastPrice}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

import { PAIRS, type PairId } from "@/lib/market/pairs";
import { TIMEFRAMES, mtfLadder, type TimeframeId } from "@/lib/market/timeframes";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function SettingsBar({
  pair,
  timeframe,
  pivot,
  sessionStart,
  sessionEnd,
  source,
  onPair,
  onTimeframe,
  onPivot,
  onSession,
}: {
  pair: PairId;
  timeframe: TimeframeId;
  pivot: number;
  sessionStart: number;
  sessionEnd: number;
  source?: string;
  onPair: (id: PairId) => void;
  onTimeframe: (tf: TimeframeId) => void;
  onPivot: (n: number) => void;
  onSession: (start: number, end: number) => void;
}) {
  const autoTf = useAppStore((s) => s.robot.autoTf);
  const patchRobot = useAppStore((s) => s.patchRobot);
  const ladder = mtfLadder(timeframe);
  const sourceLabel =
    source === "live"
      ? "Twelve Data live"
      : source === "snapshot"
        ? "Historique local"
        : source === "daily"
          ? "Profil session (closes)"
          : source === "synthetic"
            ? "Profil démonstration"
            : null;

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4">
        <label className="flex min-w-36 flex-1 flex-col gap-1.5 text-[11px] uppercase tracking-[0.14em] text-faint">
          Paire
          <select
            className="h-11 rounded-[var(--radius-sm)] border border-border bg-bg px-3 text-sm text-fg"
            value={pair}
            onChange={(e) => onPair(e.target.value as PairId)}
          >
            {PAIRS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex w-28 flex-col gap-1.5 text-[11px] uppercase tracking-[0.14em] text-faint">
          Swing
          <input
            type="number"
            min={3}
            max={15}
            value={pivot}
            onChange={(e) => onPivot(Number(e.target.value) || 5)}
            className="h-11 rounded-[var(--radius-sm)] border border-border bg-bg px-3 font-mono text-sm tabular-nums text-fg"
          />
        </label>
        <label className="flex w-24 flex-col gap-1.5 text-[11px] uppercase tracking-[0.14em] text-faint">
          Début
          <input
            type="number"
            min={0}
            max={23}
            value={sessionStart}
            onChange={(e) => onSession(Number(e.target.value) || 0, sessionEnd)}
            className="h-11 rounded-[var(--radius-sm)] border border-border bg-bg px-3 font-mono text-sm tabular-nums text-fg"
          />
        </label>
        <label className="flex w-24 flex-col gap-1.5 text-[11px] uppercase tracking-[0.14em] text-faint">
          Fin
          <input
            type="number"
            min={0}
            max={23}
            value={sessionEnd}
            onChange={(e) => onSession(sessionStart, Number(e.target.value) || 0)}
            className="h-11 rounded-[var(--radius-sm)] border border-border bg-bg px-3 font-mono text-sm tabular-nums text-fg"
          />
        </label>
        {sourceLabel ? (
          <div className="text-[11px] text-muted sm:ml-auto">{sourceLabel}</div>
        ) : null}
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] uppercase tracking-[0.14em] text-faint">Unité de temps</div>
          {autoTf ? (
            <div className="text-[11px] text-muted">
              AUTO D1 H4 H1 M15 M5
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              patchRobot({ autoTf: true });
              onTimeframe("H1");
            }}
            className={cn(
              "h-11 min-w-14 rounded-[var(--radius-sm)] border px-3 text-sm",
              autoTf ? "border-accent bg-session-soft text-fg" : "border-border text-muted hover:text-fg",
            )}
          >
            AUTO
          </button>
          {TIMEFRAMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                patchRobot({ autoTf: false });
                onTimeframe(t.id);
              }}
              className={cn(
                "h-11 min-w-12 rounded-[var(--radius-sm)] border px-3 text-sm tabular-nums",
                !autoTf && timeframe === t.id
                  ? "border-accent bg-session-soft text-fg"
                  : autoTf && (t.id === ladder.bias || t.id === ladder.structure || t.id === ladder.entry)
                    ? "border-accent/40 text-fg"
                    : "border-border text-muted hover:text-fg",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

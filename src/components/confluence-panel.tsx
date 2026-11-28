import type { BarSnapshot, Setup } from "@/lib/smc/types";
import { formatPrice, type PairInfo } from "@/lib/market/pairs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SendTelegramButton } from "@/components/send-telegram-button";
import { Mt5TicketCard } from "@/components/mt5-ticket";
import { useAppStore } from "@/lib/store";
import type { TripleRead } from "@/lib/robot/triple";
import { cn } from "@/lib/utils";

function Row({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border py-2.5 last:border-0">
      <div>
        <div className="text-sm text-fg">{label}</div>
        {detail ? <div className="mt-0.5 text-[11px] text-muted">{detail}</div> : null}
      </div>
      <span
        className={cn(
          "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider",
          ok ? "bg-buy/15 text-buy" : "bg-surface-2 text-faint",
        )}
      >
        {ok ? "OK" : "—"}
      </span>
    </div>
  );
}

export function ConfluencePanel({
  triple,
  current,
  lastSetup,
  pair,
  onLog,
  lastPrice,
}: {
  triple: TripleRead;
  current: BarSnapshot | null;
  lastSetup: Setup | null;
  pair: PairInfo;
  onLog?: (setup: Setup) => void;
  lastPrice?: number;
}) {
  const timeframe = useAppStore((s) => s.timeframe);
  const ready = triple.side !== "flat";

  return (
    <aside className="flex flex-col gap-4">
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-[var(--shadow-panel)]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium tracking-wide text-muted">Trois accords</h2>
          <Badge tone={ready ? "buy" : "muted"}>{ready ? "ORDRE" : "SCAN"}</Badge>
        </div>
        <Row
          ok={triple.sr !== "flat"}
          label="Support / résistance"
          detail={triple.sr === "flat" ? triple.srNote : `${triple.srNote} · ${triple.sr.toUpperCase()}`}
        />
        <Row
          ok={triple.smc !== "flat" && triple.smc === triple.sr}
          label="SMC"
          detail={triple.smc === "flat" ? triple.smcNote : `${triple.smcNote} · ${triple.smc.toUpperCase()}`}
        />
        <Row
          ok={triple.ict !== "flat" && triple.ict === triple.sr}
          label="ICT"
          detail={triple.ict === "flat" ? triple.ictNote : `${triple.ictNote} · ${triple.ict.toUpperCase()}`}
        />
      </div>

      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">Dealing range</h2>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-xs tabular-nums">
          {[
            ["BSL", current?.swingHigh],
            ["SSL", current?.swingLow],
            ["EQ 50%", current?.z50],
            ["SL", current?.z786],
            ["TP", current?.z1272],
          ].map(([k, v]) => (
            <div key={String(k)} className="flex justify-between gap-2">
              <dt className="text-faint">{k}</dt>
              <dd className="text-fg">{v == null ? "—" : formatPrice(v as number, pair.digits)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {lastSetup ? (
        <div className="flex flex-col gap-3">
          <Mt5TicketCard pair={pair.id} setup={lastSetup} timeframe={timeframe} live lastPrice={lastPrice} />
          {onLog ? (
            <div className="flex flex-col gap-2">
              <Button className="w-full" variant="secondary" size="sm" onClick={() => onLog(lastSetup)}>
                Journaliser
              </Button>
              <SendTelegramButton pair={pair.id} setup={lastSetup} full />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface p-4 text-sm text-muted">
          En attente : support ou résistance, structure SMC, et ICT du même côté.
        </div>
      )}
    </aside>
  );
}

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { buildMt5Ticket, copyText } from "@/lib/mt5/ticket";
import type { Setup } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import { cn } from "@/lib/utils";

async function copyTicket(value: string, label: string) {
  const ok = await copyText(value);
  if (ok) toast.success(`${label} copié — colle dans MT5.`);
  else toast.error("Copie impossible. Sélectionne le texte à la main.");
}

function CopyCell({ label, value, tone }: { label: string; value: string; tone?: "buy" | "sell" }) {
  return (
    <button
      type="button"
      onClick={() => void copyTicket(value, label)}
      className="rounded-[var(--radius-sm)] border border-border bg-bg px-3 py-2 text-left transition-colors duration-150 hover:border-border-strong"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-[0.12em] text-faint">{label}</span>
        <Copy className="size-3 text-faint" />
      </div>
      <div
        className={cn(
          "mt-1 font-mono text-sm tabular-nums",
          tone === "buy" ? "text-buy" : tone === "sell" ? "text-sell" : "text-fg",
        )}
      >
        {value}
      </div>
    </button>
  );
}

export function CopyMt5Button({
  pair,
  setup,
  timeframe = "H1",
  lastPrice,
}: {
  pair: PairId;
  setup: Setup;
  timeframe?: TimeframeId;
  lastPrice?: number;
}) {
  const t = buildMt5Ticket(pair, setup, timeframe, lastPrice);
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="h-11 shrink-0"
      onClick={() => void copyTicket(t.block, "Ticket MT5")}
    >
      <Copy />
      Copier MT5
    </Button>
  );
}

export function Mt5TicketCard({
  pair,
  setup,
  timeframe,
  live,
  compact,
  lastPrice,
}: {
  pair: PairId;
  setup: Setup;
  timeframe: TimeframeId;
  live?: boolean;
  compact?: boolean;
  lastPrice?: number;
}) {
  const t = buildMt5Ticket(pair, setup, timeframe, lastPrice);

  if (compact) {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 rounded-[var(--radius-md)] border p-3 sm:flex-row sm:items-center sm:justify-between",
          setup.side === "buy" ? "border-buy/30 bg-buy/5" : "border-sell/30 bg-sell/5",
        )}
      >
        <div className="min-w-0">
          <p className={cn("text-sm font-medium", setup.side === "buy" ? "text-buy" : "text-sell")}>
            {t.side} {t.symbol}
            <span className="ml-2 text-xs font-normal text-muted">
              {t.type} · {setup.grade}
            </span>
          </p>
          <p className="mt-1 break-all font-mono text-xs tabular-nums text-muted">
            {t.entry} · SL {t.sl} · TP {t.tp2} · lot {t.lot} · RR {t.rr}
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-11 shrink-0"
          onClick={() => void copyTicket(t.block, "Ticket MT5")}
        >
          <Copy />
          Copier MT5
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-[var(--radius-lg)] border p-4",
        setup.side === "buy" ? "border-buy/30 bg-buy/5" : "border-sell/30 bg-sell/5",
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            {live ? "Position live · tape un champ pour copier" : "Ticket MT5"}
          </p>
          <p className="mt-1 text-lg font-medium tracking-tight">
            {t.side} {t.symbol}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={t.type === "MARKET" ? "session" : "fib"}>{t.type}</Badge>
          <Badge tone={setup.side === "buy" ? "buy" : "sell"}>{setup.grade}</Badge>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <CopyCell label="Prix / entrée" value={t.entry} />
        <CopyCell label="SL" value={t.sl} tone="sell" />
        <CopyCell label="TP" value={t.tp2} tone="buy" />
        <CopyCell label="TP1 (1R)" value={t.tp1} />
        <CopyCell label="Volume" value={t.lot} />
        <CopyCell label="Symbole" value={t.symbol} />
      </div>
      <pre className="mt-3 overflow-x-auto rounded-[var(--radius-md)] border border-border bg-bg px-3 py-2 font-mono text-xs leading-relaxed text-fg">
        {t.block}
      </pre>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Button className="flex-1" onClick={() => void copyTicket(t.block, "Ticket")}>
          <Copy />
          Copier tout le ticket
        </Button>
        <Button variant="secondary" className="flex-1" onClick={() => void copyTicket(t.line, "Ligne MT5")}>
          <Copy />
          Ligne unique
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">
        MT5 → Nouvel ordre → type {t.type} → colle Volume, Prix, SL, TP. Un tap
        sur un champ copie juste cette valeur.
      </p>
    </div>
  );
}

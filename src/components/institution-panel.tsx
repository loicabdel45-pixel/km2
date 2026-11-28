import { useEffect, useState } from "react";
import type { Candle, SmcResult } from "@/lib/smc/types";
import { mapInstitutions } from "@/lib/smc/institutions";
import { narrateInstitutions } from "@/lib/ai/institutions";
import { formatPrice, type PairInfo } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import { Badge } from "@/components/ui/badge";

export function InstitutionPanel({
  candles,
  analysis,
  pair,
  timeframe,
}: {
  candles: Candle[];
  analysis: SmcResult;
  pair: PairInfo;
  timeframe: TimeframeId;
}) {
  const map = mapInstitutions(candles, analysis, pair.pip);
  const px = (n: number | null) => (n == null ? "—" : formatPrice(n, pair.digits));
  const [ai, setAi] = useState<string | null>(null);

  const fingerprint = [
    pair.id,
    timeframe,
    map.side,
    map.status,
    px(map.zoneLow),
    px(map.zoneHigh),
    px(map.theirExit),
    px(map.yourExit),
    map.entryOpen ? "1" : "0",
  ].join("|");

  useEffect(() => {
    let cancelled = false;
    setAi(null);
    if (map.status === "aucun" || map.theirExit == null) return;
    void narrateInstitutions({
      data: {
        pair: pair.label,
        timeframe,
        side: map.side,
        zone:
          map.zoneLow != null && map.zoneHigh != null
            ? `${map.zoneKind} ${px(map.zoneLow)}–${px(map.zoneHigh)}`
            : null,
        entry: map.entryOpen ? px(map.entry) : null,
        theirExit: px(map.theirExit),
        yourExit: px(map.yourExit),
        pool: map.pool,
        entryOpen: map.entryOpen,
        status: map.status,
      },
    })
      .then((res) => {
        if (cancelled || !res.ok) return;
        const exit = px(map.yourExit);
        const theirs = px(map.theirExit);
        if ((exit !== "—" && res.text.includes(exit)) || (theirs !== "—" && res.text.includes(theirs))) {
          setAi(res.text);
        }
      })
      .catch(() => {
        if (!cancelled) setAi(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fingerprint]);

  const tone = map.side === "sell" ? "sell" : map.status === "aucun" ? "muted" : "buy";

  return (
    <section className="rounded-[var(--radius-lg)] border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium">Zones institutions</h2>
        <div className="flex gap-2">
          <Badge tone={tone}>{map.status === "aucun" ? "AUCUN" : map.side === "buy" ? "BUY" : "SELL"}</Badge>
          <Badge tone={map.status === "trop-tard" ? "sell" : map.entryOpen ? "buy" : "muted"}>
            {map.status === "trop-tard" ? "Sortie déjà prise" : map.entryOpen ? "Entrée ouverte" : "Pas d'entrée"}
          </Badge>
        </div>
      </div>
      <p className="px-4 pt-3 text-sm leading-relaxed text-muted">{ai ?? map.note}</p>
      <dl className="grid gap-3 px-4 py-4 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] uppercase tracking-[0.14em] text-faint">Leur entrée</dt>
          <dd className="mt-1 font-mono text-sm tabular-nums">
            {map.zoneLow != null ? `${px(map.zoneLow)} – ${px(map.zoneHigh)}` : "—"}
          </dd>
          <dd className="text-[11px] text-faint">{map.zoneKind ?? "aucune zone fraîche"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-[0.14em] text-faint">Elles sortent</dt>
          <dd className="mt-1 font-mono text-sm tabular-nums text-fib">{px(map.theirExit)}</dd>
          <dd className="text-[11px] text-faint">{map.pool ?? "liquidité"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-[0.14em] text-faint">Tu sors avant</dt>
          <dd className="mt-1 font-mono text-sm tabular-nums text-buy">{px(map.yourExit)}</dd>
          <dd className="text-[11px] text-faint">
            {map.status === "sors" ? "ferme maintenant" : map.status === "trop-tard" ? "déjà passé" : "avant le raid"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-[0.14em] text-faint">Stop sous la zone</dt>
          <dd className="mt-1 font-mono text-sm tabular-nums text-sell">{map.entryOpen ? px(map.sl) : "—"}</dd>
          <dd className="text-[11px] text-faint">
            {map.chochAge == null ? "pas de CHOCH" : `CHOCH il y a ${map.chochAge} bougie${map.chochAge > 1 ? "s" : ""}`}
          </dd>
        </div>
      </dl>
      {map.volumes.length > 0 ? (
        <div className="border-t border-border px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-faint">
            {map.volumeReal ? "Volume accumulé dans la zone" : "Activité accumulée dans la zone"}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {map.volumes.map((v) => (
              <li key={v.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-muted">{v.label}</span>
                  <span className="font-mono tabular-nums">{v.pct.toFixed(1)}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-fib" style={{ width: `${Math.min(100, v.pct)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            {map.volumeReal
              ? "Part du volume réel de la série qui a été échangé dans la zone."
              : "Le flux FX n’envoie pas le volume. Chaque bougie répartit son parcours (plus haut – plus bas) sur les prix touchés."}
          </p>
        </div>
      ) : null}
    </section>
  );
}

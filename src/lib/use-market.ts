import { useEffect, useMemo, useState } from "react";
import { getOhlc } from "@/lib/market/get-ohlc";
import { getPair, type PairId } from "@/lib/market/pairs";
import { unpackCandles, type OhlcPack, type OhlcResponse } from "@/lib/market/ohlc";
import { getTimeframe, type TimeframeId } from "@/lib/market/timeframes";
import { runSmc } from "@/lib/smc/engine";
import { simulateTrades } from "@/lib/smc/backtest";
import { analyzeTriple } from "@/lib/robot/triple";
import type { Candle, SmcConfig } from "@/lib/smc/types";

export function useMarket(pair: PairId, config: SmcConfig, timeframe: TimeframeId = "H1") {
  const [pack, setPack] = useState<OhlcResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tf = getTimeframe(timeframe);

  useEffect(() => {
    let cancelled = false;
    const info = getPair(pair);
    setLoading(true);
    setError(null);

    const loadSnapshot = async () => {
      if (timeframe !== "H1" || !info.snapshot) return null;
      try {
        const res = await fetch(info.snapshot);
        if (!res.ok) return null;
        const json = (await res.json()) as OhlcPack;
        const candles = unpackCandles(json.candles);
        if (!candles.length) return null;
        return {
          pair,
          timeframe: "H1" as const,
          source: "snapshot" as const,
          from: candles[0]!.time,
          to: candles[candles.length - 1]!.time,
          candles,
        };
      } catch {
        return null;
      }
    };

    const pull = async (fresh: boolean) => {
      if (fresh && typeof document !== "undefined" && document.hidden) return;
      try {
        const live = await getOhlc({ data: { pair, timeframe, bars: tf.bars, fresh } });
        if (cancelled) return;
        if (live.candles.length > 40) setPack(live);
        else if (!fresh) setError("Aucune donnée pour cette paire.");
      } catch {
        if (!cancelled && !fresh) setError("Flux marché indisponible.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    (async () => {
      const snap = await loadSnapshot();
      if (snap && !cancelled) {
        setPack(snap);
        setLoading(false);
      }
      await pull(false);
    })();

    const id = window.setInterval(() => {
      void pull(true);
    }, tf.pollMs);

    const onVis = () => {
      if (!document.hidden) void pull(true);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [pair, timeframe, tf.bars, tf.pollMs]);

  const candles: Candle[] = pack?.candles ?? [];
  const analysis = useMemo(() => runSmc(candles, config), [candles, config]);
  const triple = useMemo(() => analyzeTriple(candles, analysis), [candles, analysis]);
  const info = getPair(pair);
  const stats = useMemo(
    () => simulateTrades(candles, triple.setups, info.pip),
    [candles, triple.setups, info.pip],
  );

  return { pack, candles, analysis, triple, stats, loading, error, info, timeframe: tf };
}

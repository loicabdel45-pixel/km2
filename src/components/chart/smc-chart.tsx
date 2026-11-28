import { useEffect, useRef, useState } from "react";
import type {
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { Candle, Setup, SmcResult } from "@/lib/smc/types";
import { CHART } from "@/lib/chart-theme";
import { formatPrice, type PairInfo } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import { readSr } from "@/lib/robot/sr";
import { mapInstitutions } from "@/lib/smc/institutions";

type ChartApi = {
  chart: IChartApi;
  series: ISeriesApi<"Candlestick">;
  markers: ISeriesMarkersPluginApi<Time>;
  lines: ReturnType<ISeriesApi<"Candlestick">["createPriceLine"]>[];
};

export function SmcChart({
  candles,
  analysis,
  pair,
  timeframe = "H1",
  height = 460,
}: {
  candles: Candle[];
  analysis: SmcResult;
  pair: PairInfo;
  timeframe?: TimeframeId;
  height?: number;
}) {
  const chartHostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<ChartApi | null>(null);
  const [ready, setReady] = useState(0);

  useEffect(() => {
    const host = chartHostRef.current;
    if (!host) return;
    let disposed = false;
    let ro: ResizeObserver | null = null;

    (async () => {
      const lc = await import("lightweight-charts");
      if (disposed || !chartHostRef.current) return;
      const chart = lc.createChart(chartHostRef.current, {
        layout: {
          background: { color: CHART.bg },
          textColor: CHART.text,
          fontFamily: "IBM Plex Sans, sans-serif",
          attributionLogo: false,
        },
        grid: {
          vertLines: { color: CHART.grid },
          horzLines: { color: CHART.grid },
        },
        rightPriceScale: {
          borderColor: CHART.border,
          scaleMargins: { top: 0.08, bottom: 0.08 },
        },
        timeScale: {
          borderColor: CHART.border,
          timeVisible: true,
          secondsVisible: false,
        },
        crosshair: {
          vertLine: { color: CHART.cross, width: 1, style: 2, labelBackgroundColor: "#171a20" },
          horzLine: { color: CHART.cross, width: 1, style: 2, labelBackgroundColor: "#171a20" },
        },
        width: chartHostRef.current.clientWidth || 320,
        height,
      });
      const series = chart.addSeries(lc.CandlestickSeries, {
        upColor: CHART.up,
        downColor: CHART.down,
        borderUpColor: CHART.up,
        borderDownColor: CHART.down,
        wickUpColor: CHART.wickUp,
        wickDownColor: CHART.wickDown,
      });
      const markers = lc.createSeriesMarkers(series, []);
      apiRef.current = { chart, series, markers, lines: [] };
      ro = new ResizeObserver(() => {
        if (!chartHostRef.current) return;
        chart.applyOptions({ width: chartHostRef.current.clientWidth, height });
      });
      ro.observe(chartHostRef.current);
      setReady((n) => n + 1);
    })();

    return () => {
      disposed = true;
      ro?.disconnect();
      apiRef.current?.chart.remove();
      apiRef.current = null;
    };
  }, [height]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || candles.length === 0) return;
    api.series.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    const aPlus = analysis.setups.filter((s) => s.grade === "A+++");
    const events = analysis.structureEvents.slice(-18);
    api.markers.setMarkers([
      ...events.map((e) => ({
        time: e.time as UTCTimestamp,
        position: e.side === "bull" ? ("belowBar" as const) : ("aboveBar" as const),
        color: e.side === "bull" ? CHART.up : CHART.down,
        shape: "circle" as const,
        text: e.type === "choch" ? "CHOCH" : "BOS",
      })),
      ...aPlus.map((s) => ({
        time: s.time as UTCTimestamp,
        position: s.side === "buy" ? ("belowBar" as const) : ("aboveBar" as const),
        color: s.side === "buy" ? CHART.up : CHART.down,
        shape: s.side === "buy" ? ("arrowUp" as const) : ("arrowDown" as const),
        text: s.side === "buy" ? "BUY A+++" : "SELL A+++",
      })),
    ]);

    for (const line of api.lines) api.series.removePriceLine(line);
    api.lines = [];
    const fib = analysis.fib;
    if (fib.z50 != null) {
      api.lines.push(
        api.series.createPriceLine({
          price: fib.z50,
          color: CHART.fibEdge,
          lineWidth: 1,
          lineStyle: 2,
          title: "EQ 50%",
          axisLabelVisible: true,
        }),
      );
    }
    if (fib.swingHigh != null) {
      api.lines.push(
        api.series.createPriceLine({
          price: fib.swingHigh,
          color: CHART.cross,
          lineWidth: 1,
          lineStyle: 3,
          title: "BSL",
          axisLabelVisible: true,
        }),
      );
    }
    if (fib.swingLow != null) {
      api.lines.push(
        api.series.createPriceLine({
          price: fib.swingLow,
          color: CHART.cross,
          lineWidth: 1,
          lineStyle: 3,
          title: "SSL",
          axisLabelVisible: true,
        }),
      );
    }
    const sr = readSr(candles);
    if (sr.support) {
      api.lines.push(
        api.series.createPriceLine({
          price: sr.support.price,
          color: CHART.up,
          lineWidth: 1,
          lineStyle: 2,
          title: sr.support.broken ? "S cassé" : "Support",
          axisLabelVisible: true,
        }),
      );
    }
    if (sr.resistance) {
      api.lines.push(
        api.series.createPriceLine({
          price: sr.resistance.price,
          color: CHART.down,
          lineWidth: 1,
          lineStyle: 2,
          title: sr.resistance.broken ? "R cassé" : "Résistance",
          axisLabelVisible: true,
        }),
      );
    }
    const desk = mapInstitutions(candles, analysis, pair.pip);
    if (desk.theirExit != null && desk.status !== "trop-tard" && desk.status !== "aucun") {
      api.lines.push(
        api.series.createPriceLine({
          price: desk.theirExit,
          color: CHART.fibEdge,
          lineWidth: 1,
          lineStyle: 2,
          title: "Sortie eux",
          axisLabelVisible: true,
        }),
      );
    }
    if (desk.yourExit != null && desk.status !== "sors") {
      api.lines.push(
        api.series.createPriceLine({
          price: desk.yourExit,
          color: CHART.tp,
          lineWidth: 2,
          lineStyle: 0,
          title: "Toi avant",
          axisLabelVisible: true,
        }),
      );
    }
    if (desk.entryOpen && desk.entry != null) {
      api.lines.push(
        api.series.createPriceLine({
          price: desk.entry,
          color: CHART.cross,
          lineWidth: 1,
          lineStyle: 0,
          title: "Entrée eux",
          axisLabelVisible: true,
        }),
      );
    }
    const last = aPlus[aPlus.length - 1];
    const recent = last && candles.length - last.barIndex < 36;
    if (last && recent) {
      api.lines.push(
        api.series.createPriceLine({
          price: last.sl,
          color: CHART.sl,
          lineWidth: 1,
          lineStyle: 1,
          title: "SL",
        }),
      );
      api.lines.push(
        api.series.createPriceLine({
          price: last.tp,
          color: CHART.tp,
          lineWidth: 1,
          lineStyle: 1,
          title: "TP",
        }),
      );
    }

    const visible = Math.min(160, candles.length);
    api.chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, candles.length - visible),
      to: candles.length + 4,
    });
  }, [candles, analysis, pair.pip, ready]);

  useEffect(() => {
    const api = apiRef.current;
    const canvas = overlayRef.current;
    if (!api || !canvas) return;

    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const ts = api.chart.timeScale();
      const lastT = candles[candles.length - 1]?.time;

      for (const band of analysis.sessionBands) {
        const x1 = ts.timeToCoordinate(band.startTime as UTCTimestamp);
        const x2 = ts.timeToCoordinate(band.endTime as UTCTimestamp);
        if (x1 == null || x2 == null) continue;
        ctx.fillStyle = CHART.session;
        ctx.fillRect(Math.min(x1, x2), 0, Math.abs(x2 - x1), h);
      }

      const fib = analysis.fib;
      if (fib.z50 != null && fib.swingHigh != null && fib.swingLow != null) {
        const yEq = api.series.priceToCoordinate(fib.z50);
        const yHi = api.series.priceToCoordinate(fib.swingHigh);
        const yLo = api.series.priceToCoordinate(fib.swingLow);
        if (yEq != null && yHi != null) {
          ctx.fillStyle = "rgba(226,92,92,0.06)";
          ctx.fillRect(0, Math.min(yEq, yHi), w, Math.abs(yHi - yEq));
        }
        if (yEq != null && yLo != null) {
          ctx.fillStyle = "rgba(61,186,122,0.06)";
          ctx.fillRect(0, Math.min(yEq, yLo), w, Math.abs(yLo - yEq));
        }
      }

      for (const ob of analysis.orderBlocks.slice(-8)) {
        if (ob.mitigated) continue;
        const x1 = ts.timeToCoordinate(ob.time as UTCTimestamp);
        const x2 = lastT ? ts.timeToCoordinate(lastT as UTCTimestamp) : x1;
        const y1 = api.series.priceToCoordinate(ob.top);
        const y2 = api.series.priceToCoordinate(ob.bottom);
        if (x1 == null || x2 == null || y1 == null || y2 == null) continue;
        ctx.fillStyle = CHART.fib;
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.max(10, Math.abs(x2 - x1)), Math.abs(y2 - y1));
      }

      for (const fvg of analysis.fvgs.slice(-12)) {
        const x1 = ts.timeToCoordinate(fvg.startTime as UTCTimestamp);
        const x2 = ts.timeToCoordinate((fvg.filled ? fvg.endTime : (lastT ?? fvg.endTime)) as UTCTimestamp);
        const y1 = api.series.priceToCoordinate(fvg.top);
        const y2 = api.series.priceToCoordinate(fvg.bottom);
        if (x1 == null || x2 == null || y1 == null || y2 == null) continue;
        ctx.fillStyle = fvg.type === "bull" ? CHART.fvgBull : CHART.fvgBear;
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.max(8, Math.abs(x2 - x1)), Math.abs(y2 - y1));
      }
    };

    draw();
    api.chart.timeScale().subscribeVisibleLogicalRangeChange(draw);
    api.chart.timeScale().subscribeVisibleTimeRangeChange(draw);
    return () => {
      api.chart.timeScale().unsubscribeVisibleLogicalRangeChange(draw);
      api.chart.timeScale().unsubscribeVisibleTimeRangeChange(draw);
    };
  }, [analysis, candles, ready]);

  const last = candles[candles.length - 1];
  const lastSetup: Setup | undefined = analysis.setups[analysis.setups.length - 1];

  return (
    <div
      className="relative overflow-hidden rounded-[var(--radius-lg)] border border-border bg-bg"
      style={{ height }}
    >
      <div ref={chartHostRef} className="absolute inset-0 z-0" />
      <canvas
        ref={overlayRef}
        className="pointer-events-none absolute inset-0 z-10"
        style={{ width: "100%", height: "100%" }}
      />
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-1">
        <div className="rounded-[var(--radius-sm)] bg-bg/80 px-2.5 py-1.5 text-[11px] tracking-wide text-muted backdrop-blur-sm">
          <span className="font-medium text-fg">{pair.label}</span>
          <span className="mx-2 text-faint">{timeframe}</span>
          {last ? (
            <span className="font-mono tabular-nums text-fg">
              {formatPrice(last.close, pair.digits)}
            </span>
          ) : null}
        </div>
        {analysis.current?.inSession ? (
          <div className="rounded-[var(--radius-sm)] bg-session-soft px-2.5 py-1 text-[11px] font-medium text-accent">
            Session Londres · exécution
          </div>
        ) : (
          <div className="rounded-[var(--radius-sm)] bg-surface/80 px-2.5 py-1 text-[11px] text-muted">
            Hors session · analyse PREP
          </div>
        )}
      </div>
      {lastSetup ? (
        <div className="pointer-events-none absolute bottom-8 left-3 z-20 rounded-[var(--radius-sm)] bg-bg/85 px-2.5 py-1.5 text-[11px] text-muted backdrop-blur-sm">
          Dernier A+++ {lastSetup.side === "buy" ? "BUY" : "SELL"} · SL{" "}
          <span className="font-mono text-sell">{formatPrice(lastSetup.sl, pair.digits)}</span> · TP{" "}
          <span className="font-mono text-buy">{formatPrice(lastSetup.tp, pair.digits)}</span>
        </div>
      ) : null}
    </div>
  );
}

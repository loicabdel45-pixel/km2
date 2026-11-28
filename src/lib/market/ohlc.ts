import type { Candle } from "@/lib/smc/types";
import type { PairId } from "./pairs";
import type { TimeframeId } from "./timeframes";

export type CompactCandle = [number, number, number, number, number];

export type OhlcPack = {
  symbol: string;
  interval: string;
  tz: string;
  source: string;
  candles: CompactCandle[];
};

export type OhlcResponse = {
  pair: PairId;
  timeframe: TimeframeId;
  source: "live" | "snapshot" | "daily" | "synthetic";
  from: number;
  to: number;
  candles: Candle[];
  warning?: string;
};

export function unpackCandles(rows: CompactCandle[]): Candle[] {
  return rows.map(([time, open, high, low, close]) => ({
    time,
    open,
    high,
    low,
    close,
  }));
}

export function parseIsoUtc(datetime: string): number {
  const iso = datetime.includes("T") ? datetime : datetime.replace(" ", "T");
  const ms = Date.parse(iso.endsWith("Z") ? iso : `${iso}Z`);
  return Math.floor(ms / 1000);
}

export function resampleCandles(candles: Candle[], seconds: number): Candle[] {
  if (seconds <= 0 || candles.length === 0) return candles;
  const buckets = new Map<number, Candle>();
  const order: number[] = [];
  for (const c of candles) {
    const b = Math.floor(c.time / seconds) * seconds;
    const prev = buckets.get(b);
    if (!prev) {
      buckets.set(b, {
        time: b,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        ...(c.volume != null && c.volume > 0 ? { volume: c.volume } : {}),
      });
      order.push(b);
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      if (c.volume != null && c.volume > 0) prev.volume = (prev.volume ?? 0) + c.volume;
    }
  }
  return order.map((k) => buckets.get(k)!);
}

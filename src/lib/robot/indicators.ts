import type { Candle } from "@/lib/smc/types";

export function smaAt(closes: number[], i: number, period: number): number | null {
  if (i + 1 < period) return null;
  let sum = 0;
  for (let k = i - period + 1; k <= i; k++) sum += closes[k]!;
  return sum / period;
}

export function emaSeries(closes: number[], span: number): number[] {
  if (!closes.length) return [];
  const k = 2 / (span + 1);
  const out = new Array<number>(closes.length);
  out[0] = closes[0]!;
  for (let i = 1; i < closes.length; i++) {
    out[i] = closes[i]! * k + out[i - 1]! * (1 - k);
  }
  return out;
}

export function rsiSeries(closes: number[], period: number): number[] {
  const n = closes.length;
  const out = new Array<number>(n).fill(50);
  if (n < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < n; i++) {
    const d = closes[i]! - closes[i - 1]!;
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    gain = (gain * (period - 1) + g) / period;
    loss = (loss * (period - 1) + l) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function atrAt(candles: Candle[], i: number, period: number): number | null {
  if (i < period) return null;
  let sum = 0;
  for (let k = i - period + 1; k <= i; k++) {
    const prev = candles[k - 1];
    const cur = candles[k]!;
    const prevClose = prev?.close ?? cur.close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose),
    );
    sum += tr;
  }
  return sum / period;
}

export function utcDay(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

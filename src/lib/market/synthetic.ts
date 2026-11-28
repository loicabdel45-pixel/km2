import type { Candle } from "@/lib/smc/types";
import type { PairInfo } from "./pairs";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sessionVol(hourUtc: number): number {
  if (hourUtc >= 7 && hourUtc < 12) return 1.55;
  if (hourUtc >= 12 && hourUtc < 16) return 1.25;
  if (hourUtc >= 0 && hourUtc < 7) return 0.55;
  return 0.85;
}

function isForexOpen(unix: number): boolean {
  const d = new Date(unix * 1000);
  const day = d.getUTCDay();
  const hour = d.getUTCHours();
  if (day === 6) return false;
  if (day === 5 && hour >= 21) return false;
  if (day === 0 && hour < 21) return false;
  return true;
}

export function synthesizeInterval(
  pair: PairInfo,
  fromUnix: number,
  toUnix: number,
  seconds: number,
): Candle[] {
  const step = Math.max(60, seconds);
  const rng = mulberry32(hashStr(pair.id + String(step) + String(Math.floor(fromUnix / 86400))));
  const candles: Candle[] = [];
  let price = pair.typical;
  const volBase =
    pair.kind === "crypto"
      ? pair.typical * 0.0042
      : pair.kind === "metal"
        ? pair.typical * 0.0018
        : pair.typical * 0.0009;
  const scale = Math.sqrt(step / 3600);
  const aligned = Math.floor(fromUnix / step) * step;

  for (let t = aligned; t <= toUnix; t += step) {
    if (pair.kind !== "crypto" && step >= 3600 && !isForexOpen(t)) continue;
    const d = new Date(t * 1000);
    const h = d.getUTCHours();
    const sv = sessionVol(h);
    const drift = (rng() - 0.49) * volBase * 0.15 * scale;
    const shock = (rng() - 0.5) * volBase * sv * scale;
    const open = price;
    const close = Math.max(pair.typical * 0.2, open + drift + shock);
    const wick = volBase * sv * scale * (0.25 + rng() * 0.9);
    candles.push({
      time: t,
      open,
      high: Math.max(open, close) + wick * rng(),
      low: Math.min(open, close) - wick * rng(),
      close,
    });
    price = close;
  }
  return candles;
}

export function synthesizeH1(pair: PairInfo, fromUnix: number, toUnix: number): Candle[] {
  return synthesizeInterval(pair, fromUnix, toUnix, 3600);
}

export function expandDailyCloses(
  pair: PairInfo,
  days: { time: number; close: number }[],
): Candle[] {
  if (days.length < 2) {
    return synthesizeH1(pair, Math.floor(Date.now() / 1000) - 90 * 86400, Math.floor(Date.now() / 1000));
  }
  const rng = mulberry32(hashStr(pair.id + "daily"));
  const candles: Candle[] = [];
  for (let i = 0; i < days.length - 1; i++) {
    const a = days[i]!;
    const b = days[i + 1]!;
    const start = a.time;
    const hours = Math.max(1, Math.round((b.time - a.time) / 3600));
    let price = a.close;
    const step = (b.close - a.close) / hours;
    const volBase = pair.pip * (pair.kind === "metal" ? 18 : 8);
    for (let h = 0; h < hours; h++) {
      const t = start + h * 3600;
      if (!isForexOpen(t)) {
        price += step;
        continue;
      }
      const hourUtc = new Date(t * 1000).getUTCHours();
      const sv = sessionVol(hourUtc);
      const open = price;
      const close = open + step + (rng() - 0.5) * volBase * sv;
      const wick = volBase * sv * (0.3 + rng());
      candles.push({
        time: t,
        open,
        high: Math.max(open, close) + wick * rng(),
        low: Math.min(open, close) - wick * rng(),
        close,
      });
      price = close;
    }
  }
  return candles;
}

import type { Candle } from "@/lib/smc/types";
import { atrAt } from "./indicators";
import type { Vote } from "./types";

export type SrZone = {
  kind: "support" | "resistance";
  price: number;
  top: number;
  bottom: number;
  touches: number;
  broken: boolean;
  retest: boolean;
};

export type SrRead = {
  support: SrZone | null;
  resistance: SrZone | null;
  vote: Vote;
  note: string;
};

function pivots(candles: Candle[], left: number, right: number) {
  const highs: { i: number; price: number }[] = [];
  const lows: { i: number; price: number }[] = [];
  const n = candles.length;
  for (let i = left; i < n - right; i++) {
    const h = candles[i]!.high;
    const l = candles[i]!.low;
    let ph = true;
    let pl = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j]!.high >= h) ph = false;
      if (candles[j]!.low <= l) pl = false;
    }
    if (ph) highs.push({ i, price: h });
    if (pl) lows.push({ i, price: l });
  }
  return { highs, lows };
}

function cluster(
  points: { i: number; price: number }[],
  kind: SrZone["kind"],
  tol: number,
  lastI: number,
  lastClose: number,
): SrZone[] {
  const used = new Set<number>();
  const zones: SrZone[] = [];
  for (let a = 0; a < points.length; a++) {
    if (used.has(a)) continue;
    const group = [points[a]!];
    used.add(a);
    for (let b = a + 1; b < points.length; b++) {
      if (used.has(b)) continue;
      if (Math.abs(points[b]!.price - points[a]!.price) <= tol) {
        group.push(points[b]!);
        used.add(b);
      }
    }
    if (group.length < 2) continue;
    const prices = group.map((g) => g.price);
    const lastTouch = Math.max(...group.map((g) => g.i));
    const price = prices.reduce((s, p) => s + p, 0) / prices.length;
    const top = Math.max(...prices);
    const bottom = Math.min(...prices);
    const broken =
      kind === "resistance" ? lastClose > top + tol * 0.35 : lastClose < bottom - tol * 0.35;
    const retest = broken && lastI - lastTouch <= 12;
    zones.push({
      kind,
      price,
      top,
      bottom,
      touches: group.length,
      broken,
      retest,
    });
  }
  return zones.sort((a, b) => b.touches - a.touches);
}

function nearest(zones: SrZone[], close: number, kind: SrZone["kind"]): SrZone | null {
  const pool = zones.filter((z) => z.kind === kind);
  if (!pool.length) return null;
  return pool.slice().sort((a, b) => Math.abs(a.price - close) - Math.abs(b.price - close))[0] ?? null;
}

function inZone(z: SrZone, low: number, high: number, pad: number): boolean {
  return high >= z.bottom - pad && low <= z.top + pad;
}

/** Support / résistance : bounce, rejet, ou retest après cassure. */
export function readSr(candles: Candle[]): SrRead {
  const n = candles.length;
  const last = candles[n - 1];
  if (!last || n < 30) {
    return { support: null, resistance: null, vote: "flat", note: "S/R en formation" };
  }
  const atr = atrAt(candles, n - 1, 14) ?? last.close * 0.004;
  const tol = Math.max(atr * 0.45, last.close * 0.0008);
  const { highs, lows } = pivots(candles, 4, 4);
  const zones = [
    ...cluster(lows, "support", tol, n - 1, last.close),
    ...cluster(highs, "resistance", tol, n - 1, last.close),
  ];
  const support = nearest(zones, last.close, "support");
  const resistance = nearest(zones, last.close, "resistance");
  const bullBar = last.close >= last.open;
  const bearBar = last.close <= last.open;
  const pad = tol * 0.6;

  let vote: Vote = "flat";
  let note = "Prix entre support et résistance";

  if (support && inZone(support, last.low, last.high, pad)) {
    if (support.broken && support.retest && bearBar) {
      vote = "sell";
      note = "Retest support cassé — résistance";
    } else if (!support.broken && bullBar && last.low <= support.top) {
      vote = "buy";
      note = `Rebond support (${support.touches} touches)`;
    }
  }
  if (vote === "flat" && resistance && inZone(resistance, last.low, last.high, pad)) {
    if (resistance.broken && resistance.retest && bullBar) {
      vote = "buy";
      note = "Retest résistance cassée — support";
    } else if (!resistance.broken && bearBar && last.high >= resistance.bottom) {
      vote = "sell";
      note = `Rejet résistance (${resistance.touches} touches)`;
    }
  }

  return { support, resistance, vote, note };
}

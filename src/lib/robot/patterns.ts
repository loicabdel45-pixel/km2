import type { Candle } from "@/lib/smc/types";
import type { Vote } from "./types";

export type ChartPattern = {
  name: string;
  vote: Vote;
  afterRetrace: boolean;
};

type Swing = { i: number; price: number; type: "h" | "l" };

function swings(candles: Candle[], left = 3): Swing[] {
  const out: Swing[] = [];
  const n = candles.length;
  for (let i = left; i < n - left; i++) {
    const h = candles[i]!.high;
    const l = candles[i]!.low;
    let isH = true;
    let isL = true;
    for (let j = i - left; j <= i + left; j++) {
      if (j === i) continue;
      if (candles[j]!.high >= h) isH = false;
      if (candles[j]!.low <= l) isL = false;
    }
    if (isH) out.push({ i, price: h, type: "h" });
    else if (isL) out.push({ i, price: l, type: "l" });
  }
  return out;
}

/**
 * Figures after a retracement: flag / pennant / wedge / triangle / H&S.
 * Vote only if the pattern agrees AND price has already pulled back into it.
 */
export function detectPattern(candles: Candle[]): ChartPattern | null {
  if (candles.length < 30) return null;
  const s = swings(candles, 3);
  if (s.length < 5) return null;
  const last = candles[candles.length - 1]!;
  const highs = s.filter((x) => x.type === "h").slice(-4);
  const lows = s.filter((x) => x.type === "l").slice(-4);
  if (highs.length < 3 || lows.length < 3) return null;

  const h1 = highs[highs.length - 3]!;
  const h2 = highs[highs.length - 2]!;
  const h3 = highs[highs.length - 1]!;
  const l1 = lows[lows.length - 3]!;
  const l2 = lows[lows.length - 2]!;
  const l3 = lows[lows.length - 1]!;
  const compressed = Math.abs(h3.price - l3.price) < Math.abs(h1.price - l1.price) * 0.72;
  const pulled = last.close < h3.price && last.close > l3.price;

  const fallingH = h1.price > h2.price && h2.price > h3.price;
  const risingH = h1.price < h2.price && h2.price < h3.price;
  const risingL = l1.price < l2.price && l2.price < l3.price;
  const fallingL = l1.price > l2.price && l2.price > l3.price;

  const midHigh = h2.price > h1.price && h2.price > h3.price && Math.abs(h1.price - h3.price) < (h2.price - h1.price) * 0.55;
  const midLow = l2.price < l1.price && l2.price < l3.price && Math.abs(l1.price - l3.price) < (l1.price - l2.price) * 0.55;

  if (midHigh && pulled) {
    return { name: "Head & Shoulders", vote: "sell", afterRetrace: true };
  }
  if (midLow && pulled) {
    return { name: "Inverse H&S", vote: "buy", afterRetrace: true };
  }
  if (fallingH && risingL && compressed && pulled) {
    return { name: last.close > (h3.price + l3.price) / 2 ? "Triangle ascendant" : "Pennant", vote: last.close >= (h3.price + l3.price) / 2 ? "buy" : "flat", afterRetrace: true };
  }
  if (fallingH && fallingL && compressed && pulled) {
    return { name: "Wedge descendant", vote: "buy", afterRetrace: true };
  }
  if (risingH && risingL && compressed && pulled) {
    return { name: "Wedge ascendant", vote: "sell", afterRetrace: true };
  }
  if (fallingH && !fallingL && pulled && h3.i > l3.i) {
    return { name: "Flag haussier", vote: "buy", afterRetrace: true };
  }
  if (risingL && !risingH && pulled && l3.i > h3.i) {
    return { name: "Flag baissier", vote: "sell", afterRetrace: true };
  }
  return null;
}

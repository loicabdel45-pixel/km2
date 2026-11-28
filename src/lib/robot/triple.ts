import type { Candle, Setup, SmcResult } from "@/lib/smc/types";
import type { Vote } from "./types";

export type TripleRead = {
  sr: Vote;
  smc: Vote;
  ict: Vote;
  side: Vote;
  srNote: string;
  smcNote: string;
  ictNote: string;
  setups: Setup[];
};

const EMPTY: TripleRead = {
  sr: "flat",
  smc: "flat",
  ict: "flat",
  side: "flat",
  srNote: "Pas de niveau",
  smcNote: "Pas de structure",
  ictNote: "Pas d'équilibre",
  setups: [],
};

function atr(candles: Candle[], i: number): number {
  const from = Math.max(0, i - 13);
  let s = 0;
  let n = 0;
  for (let k = from; k <= i; k += 1) {
    s += candles[k]!.high - candles[k]!.low;
    n += 1;
  }
  return n ? s / n : 0;
}

function held(candles: Candle[], from: number, to: number, price: number, tol: number, side: "buy" | "sell"): boolean {
  for (let k = from; k < to; k += 1) {
    const c = candles[k]!;
    if (side === "buy" && c.close < price - tol * 0.35) return false;
    if (side === "sell" && c.close > price + tol * 0.35) return false;
  }
  return true;
}

/**
 * Un ordre seulement si les trois sont d'accord :
 * support/résistance, structure SMC, zone ICT (discount / premium).
 */
export function analyzeTriple(candles: Candle[], analysis: SmcResult): TripleRead {
  const n = candles.length;
  if (n < 40 || analysis.bars.length < 40) return EMPTY;

  const setups: Setup[] = [];
  let lastBuy = -99;
  let lastSell = -99;
  let last: Omit<TripleRead, "setups"> = EMPTY;

  for (let i = 30; i < n; i += 1) {
    const c = candles[i]!;
    const bar = analysis.bars[i];
    if (!bar) continue;
    const range = atr(candles, i);
    const tol = Math.max(range * 0.85, c.close * 0.0008);

    let sr: Vote = "flat";
    let srLevel = 0;
    let srNote = "Prix loin des niveaux";
    let best = Infinity;

    for (const p of analysis.pivots) {
      if (p.barIndex > i - 2 || i - p.barIndex > 80) continue;
      if (p.type === "low") {
        const touch = c.low <= p.price + tol && c.close + tol * 0.2 >= p.price && c.close >= c.open;
        if (!touch || !held(candles, p.barIndex + 1, i, p.price, tol, "buy")) continue;
        const d = Math.abs(c.close - p.price);
        if (d < best) {
          best = d;
          sr = "buy";
          srLevel = p.price;
          srNote = "Rebond sur support";
        }
      } else {
        const touch = c.high >= p.price - tol && c.close - tol * 0.2 <= p.price && c.close <= c.open;
        if (!touch || !held(candles, p.barIndex + 1, i, p.price, tol, "sell")) continue;
        const d = Math.abs(c.close - p.price);
        if (d < best) {
          best = d;
          sr = "sell";
          srLevel = p.price;
          srNote = "Rejet de résistance";
        }
      }
    }

    const smc: Vote = bar.structure === "bull" ? "buy" : bar.structure === "bear" ? "sell" : "flat";
    const smcNote =
      smc === "buy" ? "Structure SMC haussière" : smc === "sell" ? "Structure SMC baissière" : "SMC en range";

    const ict: Vote = bar.discount && !bar.premium ? "buy" : bar.premium && !bar.discount ? "sell" : "flat";
    const ictNote =
      ict === "buy"
        ? "ICT discount — sous l'équilibre"
        : ict === "sell"
          ? "ICT premium — au-dessus de l'équilibre"
          : "ICT à l'équilibre";

    const side: Vote = sr !== "flat" && sr === smc && sr === ict ? sr : "flat";
    if (i === n - 1) last = { sr, smc, ict, side, srNote, smcNote, ictNote };

    if (side === "flat") continue;
    if (side === "buy" && i - lastBuy < 6) continue;
    if (side === "sell" && i - lastSell < 6) continue;

    const buf = range * 0.2;
    const sl = side === "buy" ? Math.min(c.low, srLevel) - buf : Math.max(c.high, srLevel) + buf;
    const risk = side === "buy" ? c.close - sl : sl - c.close;
    if (!(risk > 0)) continue;

    const opposite = analysis.pivots
      .filter((p) => p.barIndex < i && (side === "buy" ? p.type === "high" && p.price > c.close : p.type === "low" && p.price < c.close))
      .sort((a, b) => Math.abs(a.price - c.close) - Math.abs(b.price - c.close))[0];
    const twoR = side === "buy" ? c.close + risk * 2 : c.close - risk * 2;
    const oppOk =
      opposite &&
      (side === "buy" ? opposite.price >= c.close + risk * 1.5 : opposite.price <= c.close - risk * 1.5);
    const tp = oppOk && opposite ? opposite.price : twoR;

    setups.push({
      time: c.time,
      barIndex: i,
      side,
      grade: "A+++",
      entry: c.close,
      sl,
      tp,
      z50: bar.z50 ?? c.close,
      z618: c.close,
      z786: sl,
      z1272: tp,
      swingHigh: bar.swingHigh ?? c.high,
      swingLow: bar.swingLow ?? c.low,
      reasons: [srNote, smcNote, ictNote],
      missing: [],
    });
    if (side === "buy") lastBuy = i;
    else lastSell = i;
  }

  return { ...last, setups };
}

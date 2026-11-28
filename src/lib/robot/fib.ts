import type { BarSnapshot } from "@/lib/smc/types";
import type { Vote } from "./types";

/** ICT Optimal Trade Entry : 0.62 – 0.705 – 0.79 of the dealing range. */
export type OteZone = {
  z50: number;
  z62: number;
  z705: number;
  z79: number;
  inOte: boolean;
  sweet: boolean;
  vote: Vote;
};

export function readOte(bar: BarSnapshot | null, close: number): OteZone | null {
  if (!bar || bar.swingHigh == null || bar.swingLow == null) return null;
  const high = bar.swingHigh;
  const low = bar.swingLow;
  const range = high - low;
  if (range <= 0) return null;

  const bull = bar.structure !== "bear";
  const z = (r: number) => (bull ? high - r * range : low + r * range);
  const z50 = z(0.5);
  const z62 = z(0.62);
  const z705 = z(0.705);
  const z79 = z(0.79);
  const lo = Math.min(z62, z79);
  const hi = Math.max(z62, z79);
  const inOte = close >= lo && close <= hi;
  const sweet = Math.abs(close - z705) <= range * 0.04;

  let vote: Vote = "flat";
  if (inOte) {
    if (bull && close <= z50) vote = "buy";
    else if (!bull && close >= z50) vote = "sell";
  }
  return { z50, z62, z705, z79, inOte, sweet, vote };
}

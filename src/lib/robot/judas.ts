import type { Candle } from "@/lib/smc/types";
import { doualaDate } from "@/lib/smc/time";
import type { Vote } from "./types";

export type JudasRead = {
  asiaHigh: number;
  asiaLow: number;
  swept: "high" | "low" | null;
  vote: Vote;
};

/** Judas swing : sweep of the Asian range, then close back inside → true daily direction. */
export function readJudas(candles: Candle[], unix: number): JudasRead | null {
  if (candles.length < 8) return null;
  const d = doualaDate(unix);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const asiaFrom = Date.UTC(y, m, day, 2, 0, 0) / 1000 - 3600;
  const asiaTo = Date.UTC(y, m, day, 6, 0, 0) / 1000 - 3600;
  let high = -Infinity;
  let low = Infinity;
  let n = 0;
  for (const c of candles) {
    if (c.time < asiaFrom || c.time >= asiaTo) continue;
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    n += 1;
  }
  if (n < 3 || !Number.isFinite(high) || !Number.isFinite(low) || high <= low) return null;

  let swept: "high" | "low" | null = null;
  let vote: Vote = "flat";
  for (const c of candles) {
    if (c.time < asiaTo || c.time > unix) continue;
    if (c.low < low && c.close > low) {
      swept = "low";
      vote = "buy";
    }
    if (c.high > high && c.close < high) {
      swept = "high";
      vote = "sell";
    }
  }
  return { asiaHigh: high, asiaLow: low, swept, vote };
}

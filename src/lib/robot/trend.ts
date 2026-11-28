import type { Candle } from "@/lib/smc/types";
import type { NewsTake } from "@/lib/news/calendar";
import { atrAt, emaSeries, rsiSeries } from "./indicators";

export type NewsMode = "avoid" | "breakout" | "ignore";

export type TrendConfig = {
  fastEma: number;
  slowEma: number;
  rsiPeriod: number;
  rsiOverbought: number;
  rsiOversold: number;
  atrPeriod: number;
  atrSlMult: number;
  rr: number;
  newsMode: NewsMode;
};

export const DEFAULT_TREND: TrendConfig = {
  fastEma: 12,
  slowEma: 26,
  rsiPeriod: 14,
  rsiOverbought: 70,
  rsiOversold: 30,
  atrPeriod: 14,
  atrSlMult: 1.5,
  rr: 2,
  newsMode: "avoid",
};

export type TrendDecision = {
  signal: -1 | 0 | 1;
  crossed: boolean;
  blocked: boolean;
  emaFast: number | null;
  emaSlow: number | null;
  rsi: number | null;
  atr: number | null;
  entry: number;
  sl: number | null;
  tp: number | null;
  reason: string;
};

export function runTrend(
  candles: Candle[],
  news: NewsTake | null,
  cfg: TrendConfig = DEFAULT_TREND,
): TrendDecision {
  const n = candles.length;
  const last = candles[n - 1];
  const price = last?.close ?? 0;
  const blank: TrendDecision = {
    signal: 0,
    crossed: false,
    blocked: false,
    emaFast: null,
    emaSlow: null,
    rsi: null,
    atr: null,
    entry: price,
    sl: null,
    tp: null,
    reason: "NO_DATA",
  };
  if (!last || n < cfg.slowEma + 3) return blank;

  const closes = candles.map((c) => c.close);
  const fast = emaSeries(closes, cfg.fastEma);
  const slow = emaSeries(closes, cfg.slowEma);
  const rsi = rsiSeries(closes, cfg.rsiPeriod);
  const emaF = fast[n - 1]!;
  const emaS = slow[n - 1]!;
  const prevF = fast[n - 2]!;
  const prevS = slow[n - 2]!;
  const rsiNow = rsi[n - 1]!;
  const atr = atrAt(candles, n - 1, cfg.atrPeriod);

  const crossUp = emaF > emaS && prevF <= prevS;
  const crossDown = emaF < emaS && prevF >= prevS;
  let signal: -1 | 0 | 1 = 0;
  if (crossUp && rsiNow < cfg.rsiOverbought) signal = 1;
  else if (crossDown && rsiNow > cfg.rsiOversold) signal = -1;

  const nearNews = Boolean(news && (news.blackout || (news.impact === "high" && Math.abs(news.minutesTo) <= 30)));
  const afterNews = Boolean(news && news.minutesTo <= 0 && news.minutesTo >= -30 && news.impact === "high");
  let blocked = false;
  let reason = "HOLD";

  if (cfg.newsMode === "avoid" && nearNews) {
    blocked = true;
    signal = 0;
    reason = "NEWS_AVOID";
  } else if (cfg.newsMode === "breakout") {
    if (!afterNews) {
      if (signal !== 0) {
        blocked = true;
        signal = 0;
        reason = "WAIT_NEWS";
      }
    } else if (signal !== 0) {
      reason = "NEWS_BREAKOUT";
    }
  }

  if (!blocked && signal === 1) reason = "EMA_CROSS_UP";
  else if (!blocked && signal === -1) reason = "EMA_CROSS_DOWN";
  else if (!blocked && emaF > emaS) reason = "TREND_UP";
  else if (!blocked && emaF < emaS) reason = "TREND_DOWN";

  const sl =
    atr != null && signal !== 0
      ? signal === 1
        ? price - atr * cfg.atrSlMult
        : price + atr * cfg.atrSlMult
      : atr != null && emaF > emaS
        ? price - atr * cfg.atrSlMult
        : atr != null
          ? price + atr * cfg.atrSlMult
          : null;
  const tp =
    sl != null && signal !== 0 ? price + (price - sl) * cfg.rr : sl != null ? price + (price - sl) * cfg.rr : null;

  return {
    signal,
    crossed: crossUp || crossDown,
    blocked,
    emaFast: emaF,
    emaSlow: emaS,
    rsi: rsiNow,
    atr,
    entry: price,
    sl,
    tp,
    reason,
  };
}

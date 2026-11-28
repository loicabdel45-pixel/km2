import type { Candle } from "@/lib/smc/types";
import { atrAt, smaAt, utcDay } from "./indicators";

export type InstConfig = {
  fastMa: number;
  slowMa: number;
  atrPeriod: number;
  riskPerTrade: number;
  atrStopMult: number;
  maxPositionPct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  allowShort: boolean;
  initialEquity: number;
};

export const DEFAULT_INST: InstConfig = {
  fastMa: 50,
  slowMa: 200,
  atrPeriod: 14,
  riskPerTrade: 0.01,
  atrStopMult: 2,
  maxPositionPct: 0.2,
  maxDailyLossPct: 0.03,
  maxDrawdownPct: 0.1,
  allowShort: false,
  initialEquity: 10_000,
};

export type InstAction = "BUY" | "SELL" | "CLOSE" | "HOLD";

export type InstClosedTrade = {
  entryTime: number;
  exitTime: number;
  direction: 1 | -1;
  entry: number;
  exit: number;
  qty: number;
  sl: number | null;
  pnl: number;
  reason: string;
};

export type InstDecision = {
  action: InstAction;
  qty: number;
  stop: number | null;
  tp: number | null;
  entry: number | null;
  entryTime: number | null;
  reason: string;
  price: number;
  fast: number | null;
  slow: number | null;
  atr: number | null;
  equity: number;
  peak: number;
  dayStart: number;
  dailyLossPct: number;
  drawdownPct: number;
  halted: boolean;
  trades: number;
  wins: number;
  closed: InstClosedTrade[];
  curve: { time: number; equity: number }[];
};

export const INST_REASON: Record<string, string> = {
  SIGNAL: "Croisement MM 50/200",
  STOP_LOSS: "Stop ATR touché",
  RISK_HALT: "Coupe-circuit risque",
  HALTED: "Robot gelé (perte jour / drawdown)",
  NO_CHANGE: "Position inchangée",
  FLIP: "Retournement de tendance",
  FORCE_CLOSE: "Fermeture forcée",
  NO_DATA: "Pas assez de bougies (MM 200)",
};

function blank(cfg: InstConfig, price: number): InstDecision {
  return {
    action: "HOLD",
    qty: 0,
    stop: null,
    tp: null,
    entry: null,
    entryTime: null,
    reason: "NO_DATA",
    price,
    fast: null,
    slow: null,
    atr: null,
    equity: cfg.initialEquity,
    peak: cfg.initialEquity,
    dayStart: cfg.initialEquity,
    dailyLossPct: 0,
    drawdownPct: 0,
    halted: false,
    trades: 0,
    wins: 0,
    closed: [],
    curve: [],
  };
}

/**
 * Port of InstitutionalDisciplinedStrategy.on_bar — replayed over the whole
 * series so the last bar is the live decision, with kill-switch + ATR stop.
 */
export function runInstitutional(
  candles: Candle[],
  cfg: InstConfig = DEFAULT_INST,
): InstDecision {
  const n = candles.length;
  const last = candles[n - 1];
  if (!last || n < cfg.slowMa + 2) return blank(cfg, last?.close ?? 0);

  const closes = candles.map((c) => c.close);
  let equity = cfg.initialEquity;
  let peak = equity;
  let dayStart = equity;
  let currentDay = utcDay(candles[cfg.slowMa]!.time);
  let position = 0;
  let entry: number | null = null;
  let entryTime: number | null = null;
  let stop: number | null = null;
  let halted = false;
  let wins = 0;
  let lastAction: InstAction = "HOLD";
  let lastReason = "NO_CHANGE";
  const closed: InstClosedTrade[] = [];
  const curve: { time: number; equity: number }[] = [];

  const closePos = (exit: number, time: number, reason: string) => {
    if (position === 0 || entry == null || entryTime == null) return;
    const pnl = (exit - entry) * position;
    equity += pnl;
    peak = Math.max(peak, equity);
    if (pnl > 0) wins += 1;
    closed.push({
      entryTime,
      exitTime: time,
      direction: position > 0 ? 1 : -1,
      entry,
      exit,
      qty: Math.abs(position),
      sl: stop,
      pnl,
      reason,
    });
    position = 0;
    entry = null;
    entryTime = null;
    stop = null;
    lastAction = "CLOSE";
    lastReason = reason;
  };

  for (let i = cfg.slowMa; i < n; i++) {
    const row = candles[i]!;
    const day = utcDay(row.time);
    if (day !== currentDay) {
      currentDay = day;
      dayStart = equity;
      halted = false;
    }
    if (equity <= dayStart * (1 - cfg.maxDailyLossPct)) halted = true;
    if (equity <= peak * (1 - cfg.maxDrawdownPct)) halted = true;

    lastAction = "HOLD";
    lastReason = halted ? "HALTED" : "NO_CHANGE";

    if (halted) {
      if (position !== 0) closePos(row.close, row.time, "RISK_HALT");
      curve.push({ time: row.time, equity });
      continue;
    }

    if (position > 0 && stop != null && row.low <= stop) {
      closePos(stop, row.time, "STOP_LOSS");
      curve.push({ time: row.time, equity });
      continue;
    }
    if (position < 0 && stop != null && row.high >= stop) {
      closePos(stop, row.time, "STOP_LOSS");
      curve.push({ time: row.time, equity });
      continue;
    }

    const fast = smaAt(closes, i, cfg.fastMa);
    const slow = smaAt(closes, i, cfg.slowMa);
    const atr = atrAt(candles, i, cfg.atrPeriod);
    if (fast == null || slow == null || atr == null || atr <= 0) {
      curve.push({ time: row.time, equity });
      continue;
    }

    let signal = 0;
    if (fast > slow) signal = 1;
    else if (cfg.allowShort && fast < slow) signal = -1;

    const price = row.close;
    let target = 0;
    if (signal !== 0) {
      const stopDist = atr * cfg.atrStopMult;
      const riskCap = equity * cfg.riskPerTrade;
      const qtyRisk = riskCap / stopDist;
      const qtyCap = (equity * cfg.maxPositionPct) / price;
      const qty = Math.min(qtyRisk, qtyCap);
      target = signal === 1 ? qty : -qty;
    }

    if (Math.abs(target - position) >= 1e-10) {
      if (position !== 0 && Math.sign(target) !== Math.sign(position)) {
        closePos(price, row.time, "FLIP");
      }
      position = target;
      if (target > 0) {
        entry = price;
        entryTime = row.time;
        stop = price - atr * cfg.atrStopMult;
        lastAction = "BUY";
        lastReason = "SIGNAL";
      } else if (target < 0) {
        entry = price;
        entryTime = row.time;
        stop = price + atr * cfg.atrStopMult;
        lastAction = "SELL";
        lastReason = "SIGNAL";
      } else {
        entry = null;
        entryTime = null;
        stop = null;
        lastAction = "CLOSE";
        lastReason = "SIGNAL";
      }
    }

    const unrealized = position !== 0 && entry != null ? (row.close - entry) * position : 0;
    curve.push({ time: row.time, equity: equity + unrealized });
  }

  const i = n - 1;
  const dailyLossPct = dayStart > 0 ? Math.max(0, (dayStart - equity) / dayStart) : 0;
  const drawdownPct = peak > 0 ? Math.max(0, (peak - equity) / peak) : 0;
  const tp = entry != null && stop != null ? entry + (entry - stop) * 2 : null;
  return {
    action: lastAction,
    qty: position,
    stop,
    tp,
    entry,
    entryTime,
    reason: lastReason,
    price: last.close,
    fast: smaAt(closes, i, cfg.fastMa),
    slow: smaAt(closes, i, cfg.slowMa),
    atr: atrAt(candles, i, cfg.atrPeriod),
    equity,
    peak,
    dayStart,
    dailyLossPct,
    drawdownPct,
    halted,
    trades: closed.length,
    wins,
    closed,
    curve,
  };
}

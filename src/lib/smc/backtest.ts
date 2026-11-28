import type { BacktestStats, BacktestTrade, Candle, Setup } from "./types";

const MAX_HOLD_BARS = 48;

export function simulateTrades(
  candles: Candle[],
  setups: Setup[],
  pip: number,
): BacktestStats {
  const aPlus = setups.filter((s) => s.grade === "A+++");
  const trades: BacktestTrade[] = [];

  for (const s of aPlus) {
    const risk = Math.abs(s.entry - s.sl);
    if (risk <= 0) continue;
    const start = s.barIndex + 1;
    let result: BacktestTrade["result"] = "timeout";
    let exitTime: number | null = null;
    let exitPrice: number | null = null;

    const last = Math.min(candles.length - 1, start + MAX_HOLD_BARS - 1);
    for (let i = start; i <= last; i++) {
      const bar = candles[i]!;
      if (s.side === "buy") {
        const hitSl = bar.low <= s.sl;
        const hitTp = bar.high >= s.tp;
        if (hitSl && hitTp) {
          result = "loss";
          exitPrice = s.sl;
          exitTime = bar.time;
          break;
        }
        if (hitSl) {
          result = "loss";
          exitPrice = s.sl;
          exitTime = bar.time;
          break;
        }
        if (hitTp) {
          result = "win";
          exitPrice = s.tp;
          exitTime = bar.time;
          break;
        }
      } else {
        const hitSl = bar.high >= s.sl;
        const hitTp = bar.low <= s.tp;
        if (hitSl && hitTp) {
          result = "loss";
          exitPrice = s.sl;
          exitTime = bar.time;
          break;
        }
        if (hitSl) {
          result = "loss";
          exitPrice = s.sl;
          exitTime = bar.time;
          break;
        }
        if (hitTp) {
          result = "win";
          exitPrice = s.tp;
          exitTime = bar.time;
          break;
        }
      }
      if (i === last && result === "timeout") {
        exitPrice = bar.close;
        exitTime = bar.time;
      }
    }

    if (start >= candles.length) {
      result = "open";
      exitPrice = null;
      exitTime = null;
    }

    const signed =
      exitPrice === null
        ? 0
        : s.side === "buy"
          ? exitPrice - s.entry
          : s.entry - exitPrice;
    const rMultiple = result === "open" ? 0 : signed / risk;
    const pips = result === "open" ? 0 : signed / pip;

    trades.push({
      ...s,
      exitTime,
      exitPrice,
      result,
      rMultiple,
      pips,
    });
  }

  const closed = trades.filter((t) => t.result !== "open");
  const wins = closed.filter((t) => t.result === "win").length;
  const losses = closed.filter((t) => t.result === "loss").length;
  const timeouts = closed.filter((t) => t.result === "timeout").length;
  const winR = closed.filter((t) => t.rMultiple > 0).reduce((a, t) => a + t.rMultiple, 0);
  const lossRAbs = closed
    .filter((t) => t.rMultiple <= 0)
    .reduce((a, t) => a + Math.abs(t.rMultiple), 0);
  const netR = closed.reduce((a, t) => a + t.rMultiple, 0);
  const winrate = closed.length ? (wins / closed.length) * 100 : 0;
  const profitFactor = lossRAbs > 0 ? winR / lossRAbs : winR > 0 ? Infinity : 0;
  const expectancyR = closed.length ? netR / closed.length : 0;
  const avgWinR = wins ? winR / wins : 0;
  const avgLossR = losses || timeouts ? lossRAbs / Math.max(1, losses + timeouts) : 0;

  let peak = 0;
  let eq = 0;
  let maxDd = 0;
  const equity: { time: number; r: number }[] = [];
  for (const t of trades) {
    if (t.result === "open") continue;
    eq += t.rMultiple;
    peak = Math.max(peak, eq);
    maxDd = Math.max(maxDd, peak - eq);
    equity.push({ time: t.exitTime ?? t.time, r: eq });
  }

  return {
    trades,
    total: trades.length,
    wins,
    losses,
    timeouts,
    winrate,
    profitFactor: Number.isFinite(profitFactor) ? profitFactor : 99,
    expectancyR,
    netR,
    avgWinR,
    avgLossR,
    maxDrawdownR: maxDd,
    equity,
  };
}

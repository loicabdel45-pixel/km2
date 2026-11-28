import { isInSession } from "./time";
import type {
  BarSnapshot,
  Candle,
  Confluence,
  Fvg,
  LiquidityPool,
  OrderBlock,
  Pivot,
  SessionBand,
  Setup,
  SmcConfig,
  SmcResult,
  StructureEvent,
} from "./types";

function isPivotHigh(c: Candle[], i: number, left: number, right: number): boolean {
  const h = c[i]!.high;
  for (let j = i - left; j <= i + right; j++) {
    if (j === i) continue;
    if (c[j]!.high >= h) return false;
  }
  return true;
}

function isPivotLow(c: Candle[], i: number, left: number, right: number): boolean {
  const l = c[i]!.low;
  for (let j = i - left; j <= i + right; j++) {
    if (j === i) continue;
    if (c[j]!.low <= l) return false;
  }
  return true;
}

function atr(c: Candle[], i: number, len = 14): number {
  const from = Math.max(0, i - len + 1);
  let s = 0;
  let n = 0;
  for (let k = from; k <= i; k++) {
    s += c[k]!.high - c[k]!.low;
    n += 1;
  }
  return n ? s / n : c[i]!.high - c[i]!.low;
}

function overlap(aTop: number, aBot: number, bTop: number, bBot: number): boolean {
  return Math.min(aTop, bTop) > Math.max(aBot, bBot);
}

/**
 * Smart Money Concepts — liquidité, BOS/CHOCH, order block, FVG, premium/discount 50%.
 * Entrée type : sweep → CHOCH → retour FVG/OB. A+++ en session Londres, A++ hors session.
 */
export function runSmc(candles: Candle[], config: SmcConfig): SmcResult {
  const left = Math.max(2, config.pivotLeft);
  const right = Math.max(2, config.pivotRight);
  const n = candles.length;
  const emptyFunnel = { bars: n, session: 0, sweep: 0, choch: 0, poi: 0, a2: 0, a3: 0 };
  const emptyFib = {
    swingHigh: null as number | null,
    swingLow: null as number | null,
    z50: null as number | null,
    z618: null as number | null,
    z786: null as number | null,
    z1272: null as number | null,
  };
  if (n < left + right + 5) {
    return {
      bars: [],
      current: null,
      setups: [],
      watches: [],
      fvgs: [],
      orderBlocks: [],
      liquidity: [],
      structureEvents: [],
      pivots: [],
      sessionBands: [],
      funnel: emptyFunnel,
      fib: emptyFib,
    };
  }

  const pivots: Pivot[] = [];
  const fvgs: Fvg[] = [];
  const orderBlocks: OrderBlock[] = [];
  const structureEvents: StructureEvent[] = [];
  const liquidity: LiquidityPool[] = [];
  const setups: Setup[] = [];
  const watches: Setup[] = [];
  const bars: BarSnapshot[] = [];
  const sessionBands: SessionBand[] = [];
  const funnel = { ...emptyFunnel };

  type Swing = { i: number; time: number; price: number };
  let lastHigh: Swing | null = null;
  let prevHigh: Swing | null = null;
  let lastLow: Swing | null = null;
  let prevLow: Swing | null = null;
  let trend: "bull" | "bear" | "range" = "range";
  let lastChoch: StructureEvent | null = null;
  let lastBos: StructureEvent | null = null;
  let lastSweepSsl: { i: number; price: number } | null = null;
  let lastSweepBsl: { i: number; price: number } | null = null;
  let pending: {
    side: "buy" | "sell";
    chochBar: number;
    sweepPrice: number;
    origin: number;
    impulse: number;
    firstTouch: number;
  } | null = null;
  let lastEmitChoch = -1;
  let lastWatchChoch = -1;
  let bandStart: number | null = null;
  let lastSessionTime: number | null = null;

  const start = left + right;

  for (let i = start; i < n; i++) {
    const c = candles[i]!;
    const inSession = isInSession(c.time, config.sessionStart, config.sessionEnd);
    if (inSession) {
      if (bandStart === null) bandStart = c.time;
      lastSessionTime = c.time;
      funnel.session += 1;
    } else if (bandStart !== null && lastSessionTime !== null) {
      sessionBands.push({ startTime: bandStart, endTime: lastSessionTime });
      bandStart = null;
    }

    const pi = i - right;
    if (pi >= left && pi + right < n) {
      if (isPivotHigh(candles, pi, left, right)) {
        prevHigh = lastHigh;
        lastHigh = { i: pi, time: candles[pi]!.time, price: candles[pi]!.high };
        pivots.push({ time: lastHigh.time, price: lastHigh.price, type: "high", barIndex: pi });
        const equal =
          !!prevHigh && Math.abs(lastHigh.price - prevHigh.price) <= Math.max(atr(candles, i) * 0.15, lastHigh.price * 0.0002);
        liquidity.push({
          type: "bsl",
          time: lastHigh.time,
          price: lastHigh.price,
          equal,
          swept: false,
        });
      }
      if (isPivotLow(candles, pi, left, right)) {
        prevLow = lastLow;
        lastLow = { i: pi, time: candles[pi]!.time, price: candles[pi]!.low };
        pivots.push({ time: lastLow.time, price: lastLow.price, type: "low", barIndex: pi });
        const equal =
          !!prevLow && Math.abs(lastLow.price - prevLow.price) <= Math.max(atr(candles, i) * 0.15, lastLow.price * 0.0002);
        liquidity.push({
          type: "ssl",
          time: lastLow.time,
          price: lastLow.price,
          equal,
          swept: false,
        });
      }
    }

    let bosBull = false;
    let bosBear = false;
    let chochBull = false;
    let chochBear = false;

    if (lastHigh && c.close > lastHigh.price) {
      if (trend === "bear" || trend === "range") {
        chochBull = true;
        lastChoch = { type: "choch", side: "bull", time: c.time, price: lastHigh.price, barIndex: i };
        structureEvents.push(lastChoch);
      } else {
        bosBull = true;
        lastBos = { type: "bos", side: "bull", time: c.time, price: lastHigh.price, barIndex: i };
        structureEvents.push(lastBos);
      }
      trend = "bull";
    }
    if (lastLow && c.close < lastLow.price) {
      if (trend === "bull" || trend === "range") {
        chochBear = true;
        lastChoch = { type: "choch", side: "bear", time: c.time, price: lastLow.price, barIndex: i };
        structureEvents.push(lastChoch);
      } else {
        bosBear = true;
        lastBos = { type: "bos", side: "bear", time: c.time, price: lastLow.price, barIndex: i };
        structureEvents.push(lastBos);
      }
      trend = "bear";
    }

    let sweepSsl = false;
    let sweepBsl = false;
    if (lastHigh && c.high > lastHigh.price && c.close < lastHigh.price) {
      sweepBsl = true;
      lastSweepBsl = { i, price: lastHigh.price };
      const pool = [...liquidity].reverse().find((p) => p.type === "bsl" && !p.swept);
      if (pool) pool.swept = true;
    }
    if (lastLow && c.low < lastLow.price && c.close > lastLow.price) {
      sweepSsl = true;
      lastSweepSsl = { i, price: lastLow.price };
      const pool = [...liquidity].reverse().find((p) => p.type === "ssl" && !p.swept);
      if (pool) pool.swept = true;
    }

    if (i >= 2) {
      const a = candles[i - 2]!;
      if (c.low > a.high) {
        const fvg: Fvg = {
          type: "bull",
          startTime: a.time,
          endTime: c.time,
          top: c.low,
          bottom: a.high,
          filled: false,
        };
        fvgs.push(fvg);
        for (let k = i - 1; k >= Math.max(0, i - 8); k--) {
          const obC = candles[k]!;
          if (obC.close < obC.open) {
            orderBlocks.push({
              type: "bull",
              time: obC.time,
              top: obC.high,
              bottom: obC.low,
              mitigated: false,
            });
            break;
          }
        }
      } else if (c.high < a.low) {
        const fvg: Fvg = {
          type: "bear",
          startTime: a.time,
          endTime: c.time,
          top: a.low,
          bottom: c.high,
          filled: false,
        };
        fvgs.push(fvg);
        for (let k = i - 1; k >= Math.max(0, i - 8); k--) {
          const obC = candles[k]!;
          if (obC.close > obC.open) {
            orderBlocks.push({
              type: "bear",
              time: obC.time,
              top: obC.high,
              bottom: obC.low,
              mitigated: false,
            });
            break;
          }
        }
      }
    }

    for (const f of fvgs) {
      if (f.filled) continue;
      if (f.type === "bull" && c.low <= f.bottom) f.filled = true;
      if (f.type === "bear" && c.high >= f.top) f.filled = true;
    }
    for (const ob of orderBlocks) {
      if (ob.mitigated) continue;
      if (ob.type === "bull" && c.low < ob.bottom) ob.mitigated = true;
      if (ob.type === "bear" && c.high > ob.top) ob.mitigated = true;
    }

    const rangeHigh = lastHigh?.price ?? null;
    const rangeLow = lastLow?.price ?? null;
    const eq = rangeHigh != null && rangeLow != null ? (rangeHigh + rangeLow) / 2 : null;
    const discount = eq != null && c.close <= eq;
    const premium = eq != null && c.close >= eq;

    const liveFvg = [...fvgs].reverse().find((f) => !f.filled) ?? null;
    const liveOb = [...orderBlocks].reverse().find((o) => !o.mitigated) ?? null;
    const inBullFvg = !!liveFvg && liveFvg.type === "bull" && overlap(c.high, c.low, liveFvg.top, liveFvg.bottom);
    const inBearFvg = !!liveFvg && liveFvg.type === "bear" && overlap(c.high, c.low, liveFvg.top, liveFvg.bottom);
    const inBullOb = !!liveOb && liveOb.type === "bull" && overlap(c.high, c.low, liveOb.top, liveOb.bottom);
    const inBearOb = !!liveOb && liveOb.type === "bear" && overlap(c.high, c.low, liveOb.top, liveOb.bottom);
    const inFvg = inBullFvg || inBearFvg;
    const inOb = inBullOb || inBearOb;

    const recentChochBull = lastChoch?.side === "bull" && i - lastChoch.barIndex <= 16;
    const recentChochBear = lastChoch?.side === "bear" && i - lastChoch.barIndex <= 16;
    const recentSweepSsl = !!lastSweepSsl && i - lastSweepSsl.i <= 20;
    const recentSweepBsl = !!lastSweepBsl && i - lastSweepBsl.i <= 20;

    if (chochBull && lastLow) {
      pending = {
        side: "buy",
        chochBar: i,
        sweepPrice: lastSweepSsl?.price ?? lastLow.price,
        origin: Math.min(lastSweepSsl?.price ?? lastLow.price, lastLow.price),
        impulse: c.high,
        firstTouch: -1,
      };
    }
    if (chochBear && lastHigh) {
      pending = {
        side: "sell",
        chochBar: i,
        sweepPrice: lastSweepBsl?.price ?? lastHigh.price,
        origin: Math.max(lastSweepBsl?.price ?? lastHigh.price, lastHigh.price),
        impulse: c.low,
        firstTouch: -1,
      };
    }

    const poiBuy = inBullFvg || inBullOb;
    const poiSell = inBearFvg || inBearOb;
    const poi = (pending?.side === "buy" && poiBuy) || (pending?.side === "sell" && poiSell);

    if (sweepSsl || sweepBsl) funnel.sweep += 1;
    if (chochBull || chochBear) funnel.choch += 1;
    if (poi) funnel.poi += 1;

    const equalHighs = !!(
      lastHigh &&
      prevHigh &&
      Math.abs(lastHigh.price - prevHigh.price) <= Math.max(atr(candles, i) * 0.15, lastHigh.price * 0.0002)
    );
    const equalLows = !!(
      lastLow &&
      prevLow &&
      Math.abs(lastLow.price - prevLow.price) <= Math.max(atr(candles, i) * 0.15, lastLow.price * 0.0002)
    );

    const reasons: string[] = [];
    const missing: string[] = [];
    (inSession ? reasons : reasons).push(inSession ? "Killzone Londres" : "Fenêtre 24h");
    ((pending?.side === "buy" && recentSweepSsl) || (pending?.side === "sell" && recentSweepBsl)
      ? reasons
      : missing
    ).push("Sweep liquidité");
    ((pending?.side === "buy" && recentChochBull) || (pending?.side === "sell" && recentChochBear)
      ? reasons
      : missing
    ).push("CHOCH");
    (poi ? reasons : missing).push("FVG / Order Block");
    ((pending?.side === "buy" && discount) || (pending?.side === "sell" && premium) ? reasons : missing).push(
      "Premium / Discount 50%",
    );
    if (trend === "bull") reasons.push("Structure haussière");
    else if (trend === "bear") reasons.push("Structure baissière");
    else missing.push("Structure");

    const pdOk = pending?.side === "buy" ? discount : pending?.side === "sell" ? premium : false;
    const confluence: Confluence = {
      inSession,
      structure: trend,
      sweep: recentSweepSsl || recentSweepBsl,
      choch: recentChochBull || recentChochBear,
      bos: !!(lastBos && i - lastBos.barIndex <= 20),
      poi: inFvg || inOb,
      pdOk,
      aligned: trend !== "range",
    };

    let setup: Setup | null = null;
    const leg = pending ? Math.abs(pending.impulse - pending.origin) : 0;
    const shallow = pending
      ? pending.side === "buy"
        ? pending.impulse - leg * 0.5
        : pending.impulse + leg * 0.5
      : 0;
    const deep = pending
      ? pending.side === "buy"
        ? pending.impulse - leg * 0.79
        : pending.impulse + leg * 0.79
      : 0;
    if (pending && i > pending.chochBar) {
      const touch =
        pending.side === "buy" ? c.low <= shallow && c.high >= deep : c.high >= shallow && c.low <= deep;
      if (pending.side === "buy" && (c.close < pending.origin || c.close > pending.impulse)) pending = null;
      else if (pending.side === "sell" && (c.close > pending.origin || c.close < pending.impulse)) pending = null;
      else if (touch && pending.firstTouch < 0) pending.firstTouch = i;
      else if (pending.firstTouch >= 0 && i > pending.firstTouch + 1) pending = null;
      else if (pending.firstTouch < 0 && i - pending.chochBar > 8) pending = null;
    }
    const freshTouch = !!pending && pending.firstTouch >= 0 && i <= pending.firstTouch + 1 && i - pending.chochBar <= 8;
    const inRetrace =
      !!pending &&
      freshTouch &&
      leg > 0 &&
      i > pending.chochBar &&
      (pending.side === "buy"
        ? c.low <= shallow && c.close >= deep && c.close <= pending.impulse && c.close >= c.open
        : c.high >= shallow && c.close <= deep && c.close >= pending.impulse && c.close <= c.open);
    if (inRetrace) reasons.push("Retracement CHOCH 50–79%");
    const canEmit =
      pending &&
      lastChoch &&
      lastEmitChoch !== pending.chochBar &&
      eq != null &&
      rangeHigh != null &&
      rangeLow != null &&
      inRetrace &&
      i - pending.chochBar <= 8;

    if (canEmit && pending) {
      const a = atr(candles, i);
      const buf = a * 0.12;
      if (pending.side === "buy") {
        const sl = Math.min(pending.sweepPrice, deep, c.low) - buf;
        const risk = c.close - sl;
        if (risk > 0) {
          const liqTp = rangeHigh;
          const rrTp = c.close + risk * 2.5;
          const tp = liqTp > c.close + risk * 1.8 ? liqTp : rrTp;
          const grade: Setup["grade"] = "A+++";
          setup = {
            time: c.time,
            barIndex: i,
            side: "buy",
            grade,
            entry: c.close,
            sl,
            tp,
            z50: eq,
            z618: liveFvg ? (liveFvg.top + liveFvg.bottom) / 2 : eq,
            z786: sl,
            z1272: tp,
            swingHigh: rangeHigh,
            swingLow: rangeLow,
            reasons,
            missing: [],
          };
        }
      } else {
        const sl = Math.max(pending.sweepPrice, deep, c.high) + buf;
        const risk = sl - c.close;
        if (risk > 0) {
          const liqTp = rangeLow;
          const rrTp = c.close - risk * 2.5;
          const tp = liqTp < c.close - risk * 1.8 ? liqTp : rrTp;
          const grade: Setup["grade"] = "A+++";
          setup = {
            time: c.time,
            barIndex: i,
            side: "sell",
            grade,
            entry: c.close,
            sl,
            tp,
            z50: eq,
            z618: liveFvg ? (liveFvg.top + liveFvg.bottom) / 2 : eq,
            z786: sl,
            z1272: tp,
            swingHigh: rangeHigh,
            swingLow: rangeLow,
            reasons,
            missing: [],
          };
        }
      }
      if (setup) {
        lastEmitChoch = pending.chochBar;
        pending = null;
      }
    } else if (
      pending &&
      lastChoch &&
      lastWatchChoch !== pending.chochBar &&
      lastEmitChoch !== pending.chochBar &&
      eq != null &&
      rangeHigh != null &&
      rangeLow != null &&
      i - pending.chochBar <= 24
    ) {
      lastWatchChoch = pending.chochBar;
      const a = atr(candles, i);
      const buf = a * 0.12;
      const side = pending.side;
      const sl = side === "buy" ? pending.sweepPrice - buf : pending.sweepPrice + buf;
      const risk = Math.abs(c.close - sl);
      const tp = side === "buy" ? c.close + risk * 2.5 : c.close - risk * 2.5;
      setup = {
        time: c.time,
        barIndex: i,
        side,
        grade: "A++",
        entry: c.close,
        sl,
        tp,
        z50: eq,
        z618: eq,
        z786: sl,
        z1272: tp,
        swingHigh: rangeHigh,
        swingLow: rangeLow,
        reasons,
        missing,
      };
    }

    if (setup?.grade === "A+++") {
      setups.push(setup);
      funnel.a3 += 1;
    } else if (setup?.grade === "A++") {
      watches.push(setup);
      funnel.a2 += 1;
    }

    bars.push({
      time: c.time,
      inSession,
      structure: trend,
      swingHigh: rangeHigh,
      swingLow: rangeLow,
      z50: eq,
      z618: eq,
      z786: setup?.sl ?? null,
      z1272: setup?.tp ?? null,
      discount,
      premium,
      inFvg,
      inOb,
      chochBull: recentChochBull,
      chochBear: recentChochBear,
      bosBull: !!(lastBos?.side === "bull" && i - lastBos.barIndex <= 20),
      bosBear: !!(lastBos?.side === "bear" && i - lastBos.barIndex <= 20),
      sweepSsl: recentSweepSsl,
      sweepBsl: recentSweepBsl,
      equalHighs,
      equalLows,
      fvg: liveFvg,
      orderBlock: liveOb,
      confluence,
      setup,
    });
  }

  if (bandStart !== null && lastSessionTime !== null) {
    sessionBands.push({ startTime: bandStart, endTime: lastSessionTime });
  }

  const current = bars[bars.length - 1] ?? null;
  return {
    bars,
    current,
    setups,
    watches: watches.slice(-80),
    fvgs: fvgs.slice(-40),
    orderBlocks: orderBlocks.slice(-30),
    liquidity: liquidity.slice(-40),
    structureEvents: structureEvents.slice(-40),
    pivots: pivots.slice(-80),
    sessionBands: sessionBands.slice(-80),
    funnel,
    fib: {
      swingHigh: current?.swingHigh ?? null,
      swingLow: current?.swingLow ?? null,
      z50: current?.z50 ?? null,
      z618: current?.z50 ?? null,
      z786: current?.z786 ?? null,
      z1272: current?.z1272 ?? null,
    },
  };
}

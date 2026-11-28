import { formatPrice, getPair, type PairId, type PairInfo } from "@/lib/market/pairs";
import type { Setup, SetupGrade, SetupSide } from "@/lib/smc/types";
import type { TimeframeId } from "@/lib/market/timeframes";

export type Mt5OrderType = "MARKET" | "BUY LIMIT" | "SELL LIMIT" | "BUY STOP" | "SELL STOP";

export type Mt5Ticket = {
  symbol: string;
  side: "BUY" | "SELL";
  type: Mt5OrderType;
  entry: string;
  sl: string;
  tp1: string;
  tp2: string;
  lot: string;
  rr: string;
  pips: string;
  comment: string;
  line: string;
  block: string;
};

function roundLot(value: number, step: number, digits: number): string {
  const n = Math.max(step, Math.round(value / step) * step);
  return n.toFixed(digits);
}

export function suggestedLot(info: PairInfo, entry: number, sl: number, balance = 10_000, riskPct = 1): string {
  const risk = balance * (riskPct / 100);
  const dist = Math.abs(entry - sl);
  if (dist <= 0) return info.kind === "crypto" ? "0.010" : "0.01";
  let lot: number;
  if (info.kind === "crypto") lot = risk / dist;
  else if (info.kind === "metal") lot = risk / (dist * info.contract);
  else if (info.quote === "JPY") lot = risk / ((dist * info.contract) / Math.max(entry, 1));
  else lot = risk / (dist * info.contract);
  if (info.kind === "crypto") return roundLot(lot, 0.001, 3);
  return roundLot(lot, 0.01, 2);
}

export function levelsToSetup(input: {
  side: SetupSide;
  grade?: SetupGrade;
  time?: number;
  entry: number;
  sl: number;
  tp: number;
  note?: string;
}): Setup {
  return {
    time: input.time ?? Math.floor(Date.now() / 1000),
    barIndex: 0,
    side: input.side,
    grade: input.grade ?? "A++",
    entry: input.entry,
    sl: input.sl,
    tp: input.tp,
    z50: (input.entry + input.sl) / 2,
    z618: input.entry,
    z786: input.sl,
    z1272: input.tp,
    swingHigh: Math.max(input.entry, input.tp, input.sl),
    swingLow: Math.min(input.entry, input.tp, input.sl),
    reasons: input.note ? [input.note] : ["Ticket MT5"],
    missing: [],
  };
}

function orderType(side: "BUY" | "SELL", entry: number, last: number, pip: number): Mt5OrderType {
  const tol = Math.max(pip * 4, Math.abs(last) * 0.00025);
  if (Math.abs(entry - last) <= tol) return "MARKET";
  if (side === "BUY") return entry < last - tol ? "BUY LIMIT" : "BUY STOP";
  return entry > last + tol ? "SELL LIMIT" : "SELL STOP";
}

export function buildMt5Ticket(
  pair: PairId,
  setup: Setup,
  timeframe: TimeframeId = "H1",
  lastPrice?: number,
): Mt5Ticket {
  const info = getPair(pair);
  const side = setup.side === "buy" ? "BUY" : "SELL";
  const risk = Math.max(Math.abs(setup.entry - setup.sl), info.pip);
  const rr = Math.abs(setup.tp - setup.entry) / risk;
  const tp1Raw = setup.side === "buy" ? setup.entry + risk : setup.entry - risk;
  const entry = formatPrice(setup.entry, info.digits);
  const sl = formatPrice(setup.sl, info.digits);
  const tp1 = formatPrice(tp1Raw, info.digits);
  const tp2 = formatPrice(setup.tp, info.digits);
  const lot = suggestedLot(info, setup.entry, setup.sl);
  const pips = (risk / info.pip).toFixed(1);
  const type = orderType(side, setup.entry, lastPrice ?? setup.entry, info.pip);
  const comment = `ICT ${timeframe} ${setup.grade}`;
  const line = `${info.mt5};${side};${type};${entry};${sl};${tp2};${lot}`;
  const block = [
    `SYMBOL  ${info.mt5}`,
    `TYPE    ${type}`,
    `SIDE    ${side}`,
    `VOLUME  ${lot}`,
    `PRICE   ${entry}`,
    `SL      ${sl}`,
    `TP      ${tp2}`,
    `TP1     ${tp1} (1R)`,
    `RR      ${rr.toFixed(1)}  ·  SL ${pips} pips`,
    `COMMENT ${comment}`,
  ].join("\n");
  return {
    symbol: info.mt5,
    side,
    type,
    entry,
    sl,
    tp1,
    tp2,
    lot,
    rr: rr.toFixed(1),
    pips,
    comment,
    line,
    block,
  };
}

export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fallback */
  }
  try {
    const el = document.createElement("textarea");
    el.value = value;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.left = "-9999px";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

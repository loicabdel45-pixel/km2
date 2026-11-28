import type { Candle, Setup } from "@/lib/smc/types";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { RobotReport, Vote, PdTicket, AmdPhase } from "./types";

/** Biais / PD Array → UT de prise de position. */
export const PD_ALIGN: { ref: TimeframeId; entry: TimeframeId; label: string }[] = [
  { ref: "D1", entry: "H1", label: "Daily → H1" },
  { ref: "H4", entry: "M15", label: "H4 → M15" },
  { ref: "H1", entry: "M5", label: "H1 → M5" },
  { ref: "M15", entry: "M1", label: "M15 → M1" },
];

export type PdFrame = {
  tf: TimeframeId;
  candles: Candle[];
  report: RobotReport;
};

export type PdDecision = {
  trade: boolean;
  prep: boolean;
  side: Vote;
  setup: Setup | null;
  ticket: PdTicket | null;
  note: string;
  wickTrap: boolean;
};

type Tape = {
  lastBodyBull: number;
  lastBodyBear: number;
  lastWickBull: number;
  lastWickBear: number;
  sweepLow: number | null;
  sweepHigh: number | null;
};

function atr(c: Candle[], len = 14): number {
  const n = c.length;
  if (!n) return 0;
  const from = Math.max(0, n - len);
  let s = 0;
  for (let i = from; i < n; i += 1) s += c[i]!.high - c[i]!.low;
  return s / Math.max(1, n - from);
}

/** Corps au-delà du swing = vraie cassure. Mèche qui referme dedans = prise de liquidité. */
export function readTape(candles: Candle[], left = 3, right = 2): Tape {
  const tape: Tape = {
    lastBodyBull: -1,
    lastBodyBear: -1,
    lastWickBull: -1,
    lastWickBear: -1,
    sweepLow: null,
    sweepHigh: null,
  };
  let lastHigh: { i: number; price: number } | null = null;
  let lastLow: { i: number; price: number } | null = null;
  const n = candles.length;

  for (let i = left; i < n; i += 1) {
    const pi = i - right;
    if (pi >= left && pi + right < n) {
      let ph = true;
      let pl = true;
      for (let k = 1; k <= left; k += 1) {
        if (candles[pi]!.high <= candles[pi - k]!.high) ph = false;
        if (candles[pi]!.low >= candles[pi - k]!.low) pl = false;
      }
      for (let k = 1; k <= right; k += 1) {
        if (candles[pi]!.high < candles[pi + k]!.high) ph = false;
        if (candles[pi]!.low > candles[pi + k]!.low) pl = false;
      }
      if (ph) lastHigh = { i: pi, price: candles[pi]!.high };
      if (pl) lastLow = { i: pi, price: candles[pi]!.low };
    }
    const c = candles[i]!;
    if (lastHigh && i > lastHigh.i) {
      if (c.close > lastHigh.price) tape.lastBodyBull = i;
      else if (c.high > lastHigh.price && c.close <= lastHigh.price) {
        tape.lastWickBull = i;
        tape.sweepHigh = c.high;
      }
    }
    if (lastLow && i > lastLow.i) {
      if (c.close < lastLow.price) tape.lastBodyBear = i;
      else if (c.low < lastLow.price && c.close >= lastLow.price) {
        tape.lastWickBear = i;
        tape.sweepLow = c.low;
      }
    }
  }
  return tape;
}

/** Dernier CHOCH et son retracement 50–79 %. On n'achète pas la cassure. */
export type ChochRetrace = {
  side: "buy" | "sell";
  chochBar: number;
  broken: number;
  origin: number;
  impulse: number;
  shallow: number;
  deep: number;
  state: "break" | "wait" | "ready" | "late" | "dead";
  time: number;
};

export function findChochRetrace(candles: Candle[]): ChochRetrace | null {
  const left = 4;
  const right = 2;
  const n = candles.length;
  if (n < left + right + 8) return null;

  let lastHigh: { i: number; price: number } | null = null;
  let lastLow: { i: number; price: number } | null = null;
  let trend: "bull" | "bear" | "range" = "range";
  let event: { side: "buy" | "sell"; bar: number; broken: number; origin: number; impulse: number } | null =
    null;

  for (let i = left; i < n; i += 1) {
    const pi = i - right;
    if (pi >= left && pi + right < n) {
      let ph = true;
      let pl = true;
      for (let k = 1; k <= left; k += 1) {
        if (candles[pi]!.high <= candles[pi - k]!.high) ph = false;
        if (candles[pi]!.low >= candles[pi - k]!.low) pl = false;
      }
      for (let k = 1; k <= right; k += 1) {
        if (candles[pi]!.high < candles[pi + k]!.high) ph = false;
        if (candles[pi]!.low > candles[pi + k]!.low) pl = false;
      }
      if (ph) lastHigh = { i: pi, price: candles[pi]!.high };
      if (pl) lastLow = { i: pi, price: candles[pi]!.low };
    }
    const c = candles[i]!;
    if (lastHigh && i > lastHigh.i && c.close > lastHigh.price) {
      if (trend !== "bull" && lastLow) {
        event = {
          side: "buy",
          bar: i,
          broken: lastHigh.price,
          origin: lastLow.price,
          impulse: c.high,
        };
      }
      trend = "bull";
    }
    if (lastLow && i > lastLow.i && c.close < lastLow.price) {
      if (trend !== "bear" && lastHigh) {
        event = {
          side: "sell",
          bar: i,
          broken: lastLow.price,
          origin: lastHigh.price,
          impulse: c.low,
        };
      }
      trend = "bear";
    }
  }

  if (!event || n - 1 - event.bar > 30) return null;
  const leg = Math.abs(event.impulse - event.origin);
  if (!(leg > 0)) return null;
  const shallow = event.side === "buy" ? event.impulse - leg * 0.5 : event.impulse + leg * 0.5;
  const deep = event.side === "buy" ? event.impulse - leg * 0.79 : event.impulse + leg * 0.79;

  let dead = false;
  let extended = false;
  let firstTouch = -1;
  for (let i = event.bar + 1; i < n; i += 1) {
    const c = candles[i]!;
    const touch =
      event.side === "buy"
        ? c.low <= shallow && c.high >= deep
        : c.high >= shallow && c.low <= deep;
    if (touch && firstTouch < 0) firstTouch = i;
    if (event.side === "buy") {
      if (c.close < event.origin) dead = true;
      if (c.close > event.impulse) extended = true;
    } else {
      if (c.close > event.origin) dead = true;
      if (c.close < event.impulse) extended = true;
    }
  }

  const last = candles[n - 1]!;
  const onBreak = n - 1 === event.bar;
  const fresh = firstTouch >= 0 && n - 1 - firstTouch <= 1;
  const inZone =
    event.side === "buy"
      ? last.low <= shallow && last.close >= deep && last.close <= event.impulse
      : last.high >= shallow && last.close <= deep && last.close >= event.impulse;
  const reaction = event.side === "buy" ? last.close >= last.open : last.close <= last.open;
  const expired = n - 1 - event.bar > 8;

  let state: ChochRetrace["state"] = "wait";
  if (dead) state = "dead";
  else if (onBreak) state = "break";
  else if (expired || extended || (firstTouch >= 0 && !fresh)) state = "late";
  else if (inZone && reaction && fresh) state = "ready";

  return {
    side: event.side,
    chochBar: event.bar,
    broken: event.broken,
    origin: event.origin,
    impulse: event.impulse,
    shallow,
    deep,
    state,
    time: candles[event.bar]!.time,
  };
}

function ltfHoldsRetrace(candles: Candle[], cr: ChochRetrace): ChochRetrace["state"] {
  if (cr.state === "dead" || cr.state === "break" || cr.state === "late") return cr.state;
  const last = candles[candles.length - 1];
  if (!last) return "wait";
  let first = -1;
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i]!;
    if (c.time < cr.time) continue;
    const touch =
      cr.side === "buy" ? c.low <= cr.shallow && c.high >= cr.deep : c.high >= cr.shallow && c.low <= cr.deep;
    if (touch) {
      first = i;
      break;
    }
  }
  if (first < 0) return "wait";
  if (candles.length - 1 - first > 1) return "late";
  const inZone =
    cr.side === "buy"
      ? last.low <= cr.shallow && last.close >= cr.deep && last.close <= cr.impulse
      : last.high >= cr.shallow && last.close <= cr.deep && last.close >= cr.impulse;
  const reaction = cr.side === "buy" ? last.close >= last.open : last.close <= last.open;
  return inZone && reaction ? "ready" : "wait";
}
function biasOf(report: RobotReport): Vote {
  if (report.ict.bias === "bull") return "buy";
  if (report.ict.bias === "bear") return "sell";
  return "flat";
}

function buildRetrace(
  side: "buy" | "sell",
  candles: Candle[],
  cr: ChochRetrace,
  label: string,
): Setup | null {
  const last = candles[candles.length - 1];
  if (!last) return null;
  const buf = Math.max(atr(candles) * 0.12, Math.abs(last.close) * 0.0001);
  const entry = last.close;
  const sl = side === "buy" ? Math.min(last.low, cr.deep) - buf : Math.max(last.high, cr.deep) + buf;
  const risk = side === "buy" ? entry - sl : sl - entry;
  if (!(risk > 0)) return null;
  const toward = cr.impulse;
  const far = side === "buy" ? entry + risk * 2.2 : entry - risk * 2.2;
  const impulseOk =
    side === "buy" ? toward >= entry + risk * 1.8 : toward <= entry - risk * 1.8;
  const tp = impulseOk ? toward : far;
  const rr = Math.abs(tp - entry) / risk;
  if (rr < 1.8) return null;
  return {
    time: last.time,
    barIndex: candles.length - 1,
    side,
    grade: "A+++",
    entry,
    sl,
    tp,
    z50: cr.shallow,
    z618: side === "buy" ? cr.impulse - Math.abs(cr.impulse - cr.origin) * 0.62 : cr.impulse + Math.abs(cr.impulse - cr.origin) * 0.62,
    z786: cr.deep,
    z1272: tp,
    swingHigh: Math.max(cr.impulse, cr.origin, cr.broken),
    swingLow: Math.min(cr.impulse, cr.origin, cr.broken),
    reasons: [
      `Retracement CHOCH ${label}`,
      "Pas sur la cassure — retour 50–79 %",
      "Entrée sur la bougie du retracement — pas en retard",
      "SL sous le retracement · TP = impulsion",
    ],
    missing: [],
  };
}

const EMPTY: PdDecision = {
  trade: false,
  prep: false,
  side: "flat",
  setup: null,
  ticket: null,
  note: "Pas de retracement CHOCH",
  wickTrap: false,
};

/**
 * Entrée = retracement du CHOCH, jamais la bougie de cassure.
 * CHOCH sur l'UT de biais ou d'exécution, ordre quand le prix revient
 * dans le 50–79 % de l'impulsion et qu'une bougie réagit dans le sens.
 */
export function pickPdEntry(frames: PdFrame[]): PdDecision {
  const by = new Map(frames.map((f) => [f.tf, f]));
  let lock: Vote = "flat";
  let bestPrep: PdDecision | null = null;

  for (const row of PD_ALIGN) {
    const ref = by.get(row.ref);
    const entry = by.get(row.entry);
    if (ref) {
      const b = biasOf(ref.report);
      if (lock === "flat" && b !== "flat") lock = b;
    }
    if (!entry || entry.candles.length < 30) continue;

    const crEntry = findChochRetrace(entry.candles);
    const crRef = ref ? findChochRetrace(ref.candles) : null;
    let cr: ChochRetrace | null = null;
    let state: ChochRetrace["state"] = "wait";

    if (crEntry && crEntry.state !== "dead" && (lock === "flat" || crEntry.side === lock)) {
      cr = crEntry;
      state = crEntry.state;
    } else if (crRef && crRef.state !== "dead" && crRef.state !== "late" && (lock === "flat" || crRef.side === lock)) {
      cr = crRef;
      state = ltfHoldsRetrace(entry.candles, crRef);
    }
    if (!cr || state === "dead") continue;
    if (lock !== "flat" && cr.side !== lock) continue;

    const side = cr.side;
    const tape = readTape(entry.candles);
    const n = entry.candles.length;
    const wickTrap =
      side === "buy"
        ? tape.lastWickBull > tape.lastBodyBull && tape.lastWickBull >= n - 3
        : tape.lastWickBear > tape.lastBodyBear && tape.lastWickBear >= n - 3;

    let note = "Retracement CHOCH en attente";
    if (wickTrap) note = "Mèche sans clôture — pas de retracement valide";
    else if (state === "late") note = `CHOCH ${row.label} déjà parti — pas d'entrée en retard`;
    else if (state === "break") note = `CHOCH ${row.label} — on n'entre pas sur la cassure`;
    else if (state === "wait") note = `CHOCH ${row.label} — on attend le retour 50–79 %`;
    else note = `${row.label} · retracement CHOCH tenu`;

    const ticket: PdTicket = {
      label: row.label,
      ref: row.ref,
      entry: row.entry,
      via: "Retracement CHOCH",
      amd: state === "ready" ? "distribution" : state === "break" ? "manipulation" : "accumulation",
      bodyClose: state === "ready",
      wickTrap,
      ifvg: state === "ready",
      inPd: true,
      note,
    };

    const setup =
      state === "ready" && !wickTrap ? buildRetrace(side, entry.candles, cr, row.label) : null;

    if (setup) {
      return { trade: true, prep: false, side, setup, ticket, note, wickTrap: false };
    }
    if (!bestPrep) {
      bestPrep = { trade: false, prep: true, side, setup: null, ticket, note, wickTrap };
    }
  }

  return bestPrep ?? EMPTY;
}

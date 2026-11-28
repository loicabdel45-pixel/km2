export type TimeframeId = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1";

export type TimeframeInfo = {
  id: TimeframeId;
  label: string;
  seconds: number;
  twelvedata: string;
  bars: number;
  pollMs: number;
  role: string;
};

export const TIMEFRAMES: TimeframeInfo[] = [
  { id: "M1", label: "M1", seconds: 60, twelvedata: "1min", bars: 300, pollMs: 45_000, role: "Sniper" },
  { id: "M5", label: "M5", seconds: 300, twelvedata: "5min", bars: 500, pollMs: 60_000, role: "Entrée" },
  { id: "M15", label: "M15", seconds: 900, twelvedata: "15min", bars: 600, pollMs: 75_000, role: "Exécution" },
  { id: "M30", label: "M30", seconds: 1800, twelvedata: "30min", bars: 500, pollMs: 90_000, role: "Exécution" },
  { id: "H1", label: "H1", seconds: 3600, twelvedata: "1h", bars: 800, pollMs: 90_000, role: "Structure" },
  { id: "H4", label: "H4", seconds: 14400, twelvedata: "4h", bars: 400, pollMs: 180_000, role: "Biais" },
  { id: "D1", label: "D1", seconds: 86400, twelvedata: "1day", bars: 250, pollMs: 300_000, role: "Biais" },
];

export type MtfLadder = {
  bias: TimeframeId;
  structure: TimeframeId;
  entry: TimeframeId;
};

/** ICT PD Array : le niveau clé et l'UT où l'on exécute. */
export const MTF_LADDER: Record<TimeframeId, MtfLadder> = {
  D1: { bias: "D1", structure: "H4", entry: "H1" },
  H4: { bias: "H4", structure: "H1", entry: "M15" },
  H1: { bias: "H1", structure: "M15", entry: "M5" },
  M30: { bias: "H1", structure: "M15", entry: "M5" },
  M15: { bias: "M15", structure: "M5", entry: "M1" },
  M5: { bias: "H1", structure: "M15", entry: "M5" },
  M1: { bias: "M15", structure: "M5", entry: "M1" },
};

/** Toutes les UT lues avant une position. */
export const MTF_STACK: TimeframeId[] = ["D1", "H4", "H1", "M15", "M5", "M1"];
export const MTF_FAST: TimeframeId[] = ["D1", "H4", "M15", "M5"];
export const MTF_HTF: TimeframeId[] = ["D1", "H4", "H1"];
export const MTF_LTF: TimeframeId[] = ["M30", "M15", "M5", "M1"];

export function mtfLadder(id: TimeframeId): MtfLadder {
  return MTF_LADDER[id] ?? MTF_LADDER.H1;
}

export function mtfIds(_id?: TimeframeId): TimeframeId[] {
  return [...MTF_STACK];
}

export function getTimeframe(id: string | undefined | null): TimeframeInfo {
  return TIMEFRAMES.find((t) => t.id === id) ?? TIMEFRAMES[4]!;
}

export function canResampleTo(fromSec: number, toSec: number): boolean {
  return toSec > fromSec && toSec % fromSec === 0;
}

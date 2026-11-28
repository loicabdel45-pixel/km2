import type { TimeframeId } from "@/lib/market/timeframes";
import type { PairId } from "@/lib/market/pairs";
import type { Setup } from "@/lib/smc/types";
import type { IctState } from "@/lib/smc/ict";
import type { NewsTake } from "@/lib/news/calendar";

export type NewsMode = "avoid" | "breakout" | "ignore";

export type RobotStrategyId = "ict" | "infil" | "smc" | "trend" | "inst";

export type RobotKind = "trade" | "prep" | "idle" | "news" | "halt" | "close";

export type Vote = "buy" | "sell" | "flat";

export type IctChecks = {
  sweep: boolean;
  choch: boolean;
  poi: boolean;
  pd: boolean;
  side: Vote;
  rejected: string[];
};

/** @deprecated old vote board kept so persisted logs still type-check */
export type VoteBoard = IctChecks & {
  smc?: Vote;
  trend?: Vote;
  inst?: Vote;
  fib?: Vote;
  pattern?: Vote;
  sr?: Vote;
  score?: number;
  need?: number;
  patternName?: string | null;
  srNote?: string | null;
};

export type AmdPhase = "accumulation" | "manipulation" | "distribution" | "off";

/** Décision PD Array : niveau HTF → entrée LTF, après manipulation, corps seulement. */
export type PdTicket = {
  label: string;
  ref: TimeframeId;
  entry: TimeframeId;
  via: string;
  amd: AmdPhase;
  bodyClose: boolean;
  wickTrap: boolean;
  ifvg: boolean;
  inPd: boolean;
  note: string;
};

export type MtfBoardRow = {
  tf: TimeframeId;
  side: Vote;
};

export type RobotReport = {
  id: string;
  at: number;
  pair: PairId;
  timeframe: TimeframeId;
  strategy: RobotStrategyId;
  kind: RobotKind;
  inSession: boolean;
  headline: string;
  bullets: string[];
  fingerprint: string;
  setup: Setup | null;
  ict: IctState;
  news: NewsTake | null;
  sent: boolean;
  lastPrice?: number;
  votes?: VoteBoard;
  mtf?: {
    bias: TimeframeId;
    structure: TimeframeId;
    entry: TimeframeId;
    biasSide: Vote;
    structureSide: Vote;
    entrySide: Vote;
    refined: boolean;
    board?: MtfBoardRow[];
    agree?: number;
    need?: number;
    aligned?: boolean;
    veto?: string | null;
  };
  pd?: PdTicket | null;
  qty?: number;
  equity?: number;
  peak?: number;
  dailyLossPct?: number;
  drawdownPct?: number;
  halted?: boolean;
  reason?: string;
};

export const STRATEGY_META: Record<RobotStrategyId, { label: string; short: string; blurb: string }> = {
  ict: {
    label: "ICT 24h",
    short: "ICT",
    blurb: "PD Array : Daily→H1, H4→M15, H1→M5, M15→M1. Entrée après manipulation, seulement si le corps clôture.",
  },
  infil: {
    label: "ICT 24h",
    short: "ICT",
    blurb: "PD Array : Daily→H1, H4→M15, H1→M5, M15→M1. Entrée après manipulation, seulement si le corps clôture.",
  },
  smc: {
    label: "ICT 24h",
    short: "ICT",
    blurb: "PD Array : Daily→H1, H4→M15, H1→M5, M15→M1. Entrée après manipulation, seulement si le corps clôture.",
  },
  trend: {
    label: "ICT 24h",
    short: "ICT",
    blurb: "PD Array : Daily→H1, H4→M15, H1→M5, M15→M1. Entrée après manipulation, seulement si le corps clôture.",
  },
  inst: {
    label: "ICT 24h",
    short: "ICT",
    blurb: "PD Array : Daily→H1, H4→M15, H1→M5, M15→M1. Entrée après manipulation, seulement si le corps clôture.",
  },
};

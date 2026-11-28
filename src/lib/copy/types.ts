import type { PairId } from "@/lib/market/pairs";

export type TraderProfile = "zero" | "follower" | "manager";

export type SignalSide = "buy" | "sell";

export type SignalStatus = "pending" | "copied" | "skipped" | "error";

export type PositionStatus = "open" | "win" | "loss" | "closed";

export type CopySignal = {
  id: string;
  createdAt: number;
  source: string;
  raw: string;
  pair: PairId;
  side: SignalSide;
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  status: SignalStatus;
  note?: string;
};

export type PaperPosition = {
  id: string;
  signalId: string;
  pair: PairId;
  side: SignalSide;
  lots: number;
  entry: number;
  sl: number;
  tp: number;
  openedAt: number;
  closedAt?: number;
  closePrice?: number;
  status: PositionStatus;
  pnl: number;
  comment: string;
};

export type CopySettings = {
  autoCopy: boolean;
  balance: number;
  riskPercent: number;
  maxLots: number;
  magic: number;
};

export type CopyState = {
  settings: CopySettings;
  inbox: CopySignal[];
  positions: PaperPosition[];
  mt5Queue: CopySignal[];
};

export const DEFAULT_COPY_SETTINGS: CopySettings = {
  autoCopy: false,
  balance: 10_000,
  riskPercent: 1,
  maxLots: 2,
  magic: 261005,
};

export function emptyCopyState(): CopyState {
  return {
    settings: { ...DEFAULT_COPY_SETTINGS },
    inbox: [],
    positions: [],
    mt5Queue: [],
  };
}

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Présent seulement si le flux l'envoie (actions). Absent sur le FX. */
  volume?: number;
};

export type SmcConfig = {
  pivotLeft: number;
  pivotRight: number;
  sessionStart: number;
  sessionEnd: number;
};

export const DEFAULT_SMC_CONFIG: SmcConfig = {
  pivotLeft: 5,
  pivotRight: 5,
  sessionStart: 10,
  sessionEnd: 12,
};

export type Fvg = {
  type: "bull" | "bear";
  startTime: number;
  endTime: number;
  top: number;
  bottom: number;
  filled: boolean;
};

export type OrderBlock = {
  type: "bull" | "bear";
  time: number;
  top: number;
  bottom: number;
  mitigated: boolean;
};

export type StructureEvent = {
  type: "bos" | "choch";
  side: "bull" | "bear";
  time: number;
  price: number;
  barIndex: number;
};

export type LiquidityPool = {
  type: "bsl" | "ssl";
  time: number;
  price: number;
  equal: boolean;
  swept: boolean;
};

export type Pivot = {
  time: number;
  price: number;
  type: "high" | "low";
  barIndex: number;
};

export type SessionBand = {
  startTime: number;
  endTime: number;
};

export type SetupSide = "buy" | "sell";
export type SetupGrade = "A+++" | "A++";

export type Setup = {
  time: number;
  barIndex: number;
  side: SetupSide;
  grade: SetupGrade;
  entry: number;
  sl: number;
  tp: number;
  z50: number;
  z618: number;
  z786: number;
  z1272: number;
  swingHigh: number;
  swingLow: number;
  reasons: string[];
  missing: string[];
};

export type Confluence = {
  inSession: boolean;
  structure: "bull" | "bear" | "range";
  sweep: boolean;
  choch: boolean;
  bos: boolean;
  poi: boolean;
  pdOk: boolean;
  aligned: boolean;
};

export type BarSnapshot = {
  time: number;
  inSession: boolean;
  structure: "bull" | "bear" | "range";
  swingHigh: number | null;
  swingLow: number | null;
  z50: number | null;
  z618: number | null;
  z786: number | null;
  z1272: number | null;
  discount: boolean;
  premium: boolean;
  inFvg: boolean;
  inOb: boolean;
  chochBull: boolean;
  chochBear: boolean;
  bosBull: boolean;
  bosBear: boolean;
  sweepSsl: boolean;
  sweepBsl: boolean;
  equalHighs: boolean;
  equalLows: boolean;
  fvg: Fvg | null;
  orderBlock: OrderBlock | null;
  confluence: Confluence;
  setup: Setup | null;
};

export type Funnel = {
  bars: number;
  session: number;
  sweep: number;
  choch: number;
  poi: number;
  a2: number;
  a3: number;
};

export type SmcResult = {
  bars: BarSnapshot[];
  current: BarSnapshot | null;
  setups: Setup[];
  watches: Setup[];
  fvgs: Fvg[];
  orderBlocks: OrderBlock[];
  liquidity: LiquidityPool[];
  structureEvents: StructureEvent[];
  pivots: Pivot[];
  sessionBands: SessionBand[];
  funnel: Funnel;
  fib: {
    swingHigh: number | null;
    swingLow: number | null;
    z50: number | null;
    z618: number | null;
    z786: number | null;
    z1272: number | null;
  };
};

export type TradeResult = "win" | "loss" | "timeout" | "open";

export type BacktestTrade = Setup & {
  exitTime: number | null;
  exitPrice: number | null;
  result: TradeResult;
  rMultiple: number;
  pips: number;
};

export type BacktestStats = {
  trades: BacktestTrade[];
  total: number;
  wins: number;
  losses: number;
  timeouts: number;
  winrate: number;
  profitFactor: number;
  expectancyR: number;
  netR: number;
  avgWinR: number;
  avgLossR: number;
  maxDrawdownR: number;
  equity: { time: number; r: number }[];
};

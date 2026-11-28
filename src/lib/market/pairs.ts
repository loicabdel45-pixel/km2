export type PairId =
  | "USDJPY"
  | "EURUSD"
  | "GBPUSD"
  | "EURJPY"
  | "GBPJPY"
  | "AUDUSD"
  | "USDCHF"
  | "XAUUSD"
  | "BTCUSD";

export type PairInfo = {
  id: PairId;
  label: string;
  mt5: string;
  twelvedata: string;
  digits: number;
  pip: number;
  contract: number;
  snapshot?: string;
  live: boolean;
  kind: "fx" | "metal" | "crypto";
  base: string;
  quote: string;
  typical: number;
};

const ALL: PairInfo[] = [
  {
    id: "USDJPY",
    label: "USD/JPY",
    mt5: "USDJPY",
    twelvedata: "USD/JPY",
    digits: 3,
    pip: 0.01,
    contract: 100_000,
    snapshot: "/data/usdjpy-h1.json",
    live: true,
    kind: "fx",
    base: "USD",
    quote: "JPY",
    typical: 160,
  },
  {
    id: "EURUSD",
    label: "EUR/USD",
    mt5: "EURUSD",
    twelvedata: "EUR/USD",
    digits: 5,
    pip: 0.0001,
    contract: 100_000,
    snapshot: "/data/eurusd-h1.json",
    live: true,
    kind: "fx",
    base: "EUR",
    quote: "USD",
    typical: 1.16,
  },
  {
    id: "GBPUSD",
    label: "GBP/USD",
    mt5: "GBPUSD",
    twelvedata: "GBP/USD",
    digits: 5,
    pip: 0.0001,
    contract: 100_000,
    live: true,
    kind: "fx",
    base: "GBP",
    quote: "USD",
    typical: 1.35,
  },
  {
    id: "EURJPY",
    label: "EUR/JPY",
    mt5: "EURJPY",
    twelvedata: "EUR/JPY",
    digits: 3,
    pip: 0.01,
    contract: 100_000,
    live: true,
    kind: "fx",
    base: "EUR",
    quote: "JPY",
    typical: 185,
  },
  {
    id: "GBPJPY",
    label: "GBP/JPY",
    mt5: "GBPJPY",
    twelvedata: "GBP/JPY",
    digits: 3,
    pip: 0.01,
    contract: 100_000,
    live: true,
    kind: "fx",
    base: "GBP",
    quote: "JPY",
    typical: 216,
  },
  {
    id: "AUDUSD",
    label: "AUD/USD",
    mt5: "AUDUSD",
    twelvedata: "AUD/USD",
    digits: 5,
    pip: 0.0001,
    contract: 100_000,
    live: true,
    kind: "fx",
    base: "AUD",
    quote: "USD",
    typical: 0.66,
  },
  {
    id: "USDCHF",
    label: "USD/CHF",
    mt5: "USDCHF",
    twelvedata: "USD/CHF",
    digits: 5,
    pip: 0.0001,
    contract: 100_000,
    live: true,
    kind: "fx",
    base: "USD",
    quote: "CHF",
    typical: 0.8,
  },
  {
    id: "XAUUSD",
    label: "XAU/USD",
    mt5: "XAUUSD",
    twelvedata: "XAU/USD",
    digits: 2,
    pip: 0.1,
    contract: 100,
    live: true,
    kind: "metal",
    base: "XAU",
    quote: "USD",
    typical: 3450,
  },
  {
    id: "BTCUSD",
    label: "BTC/USD",
    mt5: "BTCUSD",
    twelvedata: "BTC/USD",
    digits: 2,
    pip: 1,
    contract: 1,
    live: true,
    kind: "crypto",
    base: "BTC",
    quote: "USD",
    typical: 112000,
  },
];

/** Or, BTC et GBPUSD seulement. Le reste du marché n'est plus scanné. */
export const PAIRS: PairInfo[] = ["XAUUSD", "BTCUSD", "GBPUSD"].map((id) => ALL.find((p) => p.id === id)!);

export function getPair(id: string): PairInfo {
  return ALL.find((p) => p.id === id) ?? PAIRS[0]!;
}

export function formatPrice(price: number, digits: number): string {
  return price.toFixed(digits);
}

export function pipsBetween(a: number, b: number, pip: number): number {
  return (a - b) / pip;
}

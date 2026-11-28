import { doualaHour } from "./time";
import type { Fvg } from "./types";

export type Killzone = "asia" | "london" | "ny" | "silver" | "off";

export type OrderBlock = {
  type: "bull" | "bear";
  time: number;
  top: number;
  bottom: number;
};

export type Sweep = {
  type: "buy-liq" | "sell-liq";
  time: number;
  price: number;
};

export type IctState = {
  killzone: Killzone;
  bias: "bull" | "bear" | "range";
  discount: boolean;
  premium: boolean;
  mid: number | null;
  rangeHigh: number | null;
  rangeLow: number | null;
  orderBlock: OrderBlock | null;
  sweep: Sweep | null;
  fvg: Fvg | null;
  equalHighs: boolean;
  equalLows: boolean;
  mss: "bull" | "bear" | null;
};

/** ICT 2026 windows in GMT+1 (Douala, no DST). */
export function killzoneAt(unix: number): Killzone {
  const h = doualaHour(unix);
  if (h >= 2 && h < 6) return "asia";
  if (h >= 8 && h < 11) return "london";
  if (h === 15) return "silver";
  if (h >= 13 && h < 16) return "ny";
  return "off";
}

export function isEntryKillzone(z: Killzone): boolean {
  return z === "london" || z === "ny" || z === "silver";
}

export function killzoneLabel(z: Killzone): string {
  if (z === "asia") return "Asia 02h–06h";
  if (z === "london") return "Londres 08h–11h";
  if (z === "silver") return "Silver Bullet 15h–16h";
  if (z === "ny") return "New York 13h–16h";
  return "Hors killzone";
}

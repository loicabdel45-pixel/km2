import { getPair, type PairId } from "@/lib/market/pairs";

export type NewsImpact = "high" | "medium" | "low";
export type NewsSurprise = "hawkish" | "dovish" | "inline" | "pending";

export type EcoEvent = {
  id: string;
  title: string;
  currency: string;
  country: string;
  impact: NewsImpact;
  time: number;
  forecast: string | null;
  previous: string | null;
  actual: string | null;
  source: "live" | "canon";
};

export type NewsTake = {
  title: string;
  currency: string;
  impact: NewsImpact;
  time: number;
  surprise: NewsSurprise;
  pairBias: "buy" | "sell" | "neutral";
  blackout: boolean;
  minutesTo: number;
  note: string;
};

const HAWKISH_UP = /cpi|inflation|pce|ppi|gdp|retail|payroll|nfp|non-farm|employment change|wage|pmi|ism|confidence|sentiment|rate decision|interest rate|cash rate|bank rate|refi|fomc|hawk/i;
const DOVISH_UP = /unemployment|jobless|claims|inventories/i;

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function isUsDst(unix: number): boolean {
  const d = new Date(unix * 1000);
  const y = d.getUTCFullYear();
  const mar = secondSunday(y, 3, 2);
  const nov = firstSunday(y, 11, 2);
  return unix >= mar && unix < nov;
}

function secondSunday(y: number, month: number, hourUtc: number): number {
  const first = Date.UTC(y, month - 1, 1, hourUtc, 0, 0) / 1000;
  const dow = new Date(first * 1000).getUTCDay();
  const day = 1 + ((7 - dow) % 7) + 7;
  return Date.UTC(y, month - 1, day, hourUtc, 0, 0) / 1000;
}

function firstSunday(y: number, month: number, hourUtc: number): number {
  const first = Date.UTC(y, month - 1, 1, hourUtc, 0, 0) / 1000;
  const dow = new Date(first * 1000).getUTCDay();
  const day = 1 + ((7 - dow) % 7);
  return Date.UTC(y, month - 1, day, hourUtc, 0, 0) / 1000;
}

function usEt(y: number, month: number, day: number, h: number, min: number): number {
  const guess = Date.UTC(y, month - 1, day, h + 4, min, 0) / 1000;
  const off = isUsDst(guess) ? 4 : 5;
  return Date.UTC(y, month - 1, day, h + off, min, 0) / 1000;
}

function euCet(y: number, month: number, day: number, h: number, min: number): number {
  const dst = month > 3 && month < 11;
  const off = dst ? 2 : 1;
  return Date.UTC(y, month - 1, day, h - off, min, 0) / 1000;
}

function jpJst(y: number, month: number, day: number, h: number, min: number): number {
  return Date.UTC(y, month - 1, day, h - 9, min, 0) / 1000;
}

function auAest(y: number, month: number, day: number, h: number, min: number): number {
  return Date.UTC(y, month - 1, day, h - 10, min, 0) / 1000;
}

function weekday(y: number, month: number, day: number): number {
  return new Date(Date.UTC(y, month - 1, day)).getUTCDay();
}

function firstWeekday(y: number, month: number, dow: number): number {
  for (let d = 1; d <= 7; d++) if (weekday(y, month, d) === dow) return d;
  return 1;
}

function nthWeekday(y: number, month: number, n: number, dow: number): number {
  const first = firstWeekday(y, month, dow);
  return first + (n - 1) * 7;
}

function lastWeekday(y: number, month: number, dow: number): number {
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
  for (let d = last; d >= last - 6; d--) if (weekday(y, month, d) === dow) return d;
  return last;
}

function ev(
  title: string,
  currency: string,
  impact: NewsImpact,
  time: number,
  extra?: Partial<EcoEvent>,
): EcoEvent {
  return {
    id: `${currency}|${title}|${time}`,
    title,
    currency,
    country: currency,
    impact,
    time,
    forecast: extra?.forecast ?? null,
    previous: extra?.previous ?? null,
    actual: extra?.actual ?? null,
    source: extra?.source ?? "canon",
  };
}

const FOMC_2026: [number, number, number][] = [
  [2026, 1, 28],
  [2026, 3, 18],
  [2026, 4, 29],
  [2026, 6, 17],
  [2026, 7, 29],
  [2026, 9, 16],
  [2026, 11, 4],
  [2026, 12, 9],
];

const ECB_2026: [number, number, number][] = [
  [2026, 1, 22],
  [2026, 3, 5],
  [2026, 4, 16],
  [2026, 6, 4],
  [2026, 7, 23],
  [2026, 9, 10],
  [2026, 10, 29],
  [2026, 12, 10],
];

const BOE_2026: [number, number, number][] = [
  [2026, 2, 5],
  [2026, 3, 19],
  [2026, 5, 7],
  [2026, 6, 18],
  [2026, 8, 6],
  [2026, 9, 17],
  [2026, 11, 5],
  [2026, 12, 17],
];

const BOJ_2026: [number, number, number][] = [
  [2026, 1, 23],
  [2026, 3, 19],
  [2026, 4, 28],
  [2026, 6, 16],
  [2026, 7, 31],
  [2026, 9, 18],
  [2026, 10, 30],
  [2026, 12, 18],
];

const RBA_2026: [number, number, number][] = [
  [2026, 2, 3],
  [2026, 3, 17],
  [2026, 5, 5],
  [2026, 6, 16],
  [2026, 8, 4],
  [2026, 9, 15],
  [2026, 11, 3],
  [2026, 12, 8],
];

function monthEvents(y: number, month: number): EcoEvent[] {
  const out: EcoEvent[] = [];
  const nfp = firstWeekday(y, month, 5);
  out.push(ev("Non-Farm Payrolls", "USD", "high", usEt(y, month, nfp, 8, 30)));
  out.push(ev("Unemployment Rate", "USD", "high", usEt(y, month, nfp, 8, 30)));
  out.push(ev("Average Hourly Earnings", "USD", "high", usEt(y, month, nfp, 8, 30)));
  const adp = nfp - 2;
  if (adp >= 1) out.push(ev("ADP Employment Change", "USD", "medium", usEt(y, month, adp, 8, 15)));

  const cpi = Math.min(13, lastWeekday(y, month, 3) > 13 ? 13 : nthWeekday(y, month, 2, 3));
  out.push(ev("CPI m/m", "USD", "high", usEt(y, month, cpi, 8, 30)));
  out.push(ev("Core CPI m/m", "USD", "high", usEt(y, month, cpi, 8, 30)));
  const ppi = Math.max(1, cpi - 1);
  out.push(ev("PPI m/m", "USD", "medium", usEt(y, month, ppi, 8, 30)));

  const retail = Math.min(15, nthWeekday(y, month, 3, 3));
  out.push(ev("Retail Sales m/m", "USD", "high", usEt(y, month, retail, 8, 30)));

  const ism = firstWeekday(y, month, 1);
  out.push(ev("ISM Manufacturing PMI", "USD", "high", usEt(y, month, ism, 10, 0)));
  const ismS = Math.min(5, ism + 2);
  out.push(ev("ISM Services PMI", "USD", "high", usEt(y, month, ismS, 10, 0)));

  const pce = lastWeekday(y, month, 5);
  out.push(ev("Core PCE Price Index", "USD", "high", usEt(y, month, pce, 8, 30)));

  const euCpi = nthWeekday(y, month, 1, 3);
  out.push(ev("CPI Flash y/y", "EUR", "high", euCet(y, month, euCpi, 11, 0)));
  out.push(ev("GDP q/q", "EUR", "medium", euCet(y, month, nthWeekday(y, month, 2, 4), 11, 0)));

  out.push(ev("CPI y/y", "GBP", "high", euCet(y, month, nthWeekday(y, month, 3, 3), 7, 0)));
  out.push(ev("GDP m/m", "GBP", "medium", euCet(y, month, nthWeekday(y, month, 2, 3), 7, 0)));

  out.push(ev("Tokyo CPI y/y", "JPY", "medium", jpJst(y, month, firstWeekday(y, month, 5), 9, 30)));
  out.push(ev("Employment Change", "AUD", "high", auAest(y, month, nthWeekday(y, month, 3, 4), 11, 30)));
  out.push(ev("CPI q/q", "AUD", "high", auAest(y, month, nthWeekday(y, month, 4, 3), 11, 30)));

  return out;
}

function weeklyEvents(from: number, to: number): EcoEvent[] {
  const out: EcoEvent[] = [];
  const start = new Date(from * 1000);
  const y0 = start.getUTCFullYear();
  const m0 = start.getUTCMonth() + 1;
  const d0 = start.getUTCDate();
  for (let i = -1; i <= 10; i++) {
    const t = Date.UTC(y0, m0 - 1, d0 + i) / 1000;
    const d = new Date(t * 1000);
    const y = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const dow = d.getUTCDay();
    if (dow === 4) {
      out.push(ev("Initial Jobless Claims", "USD", "high", usEt(y, month, day, 8, 30)));
    }
    if (dow === 3) {
      out.push(ev("Crude Oil Inventories", "USD", "medium", usEt(y, month, day, 10, 30)));
    }
  }
  for (const [y, m, d] of FOMC_2026) {
    out.push(ev("FOMC Rate Decision", "USD", "high", usEt(y, m, d, 14, 0)));
    out.push(ev("FOMC Statement", "USD", "high", usEt(y, m, d, 14, 0)));
    out.push(ev("FOMC Press Conference", "USD", "high", usEt(y, m, d, 14, 30)));
  }
  for (const [y, m, d] of ECB_2026) {
    out.push(ev("ECB Rate Decision", "EUR", "high", euCet(y, m, d, 14, 15)));
    out.push(ev("ECB Press Conference", "EUR", "high", euCet(y, m, d, 14, 45)));
  }
  for (const [y, m, d] of BOE_2026) {
    out.push(ev("BoE Rate Decision", "GBP", "high", euCet(y, m, d, 12, 0)));
  }
  for (const [y, m, d] of BOJ_2026) {
    out.push(ev("BoJ Rate Decision", "JPY", "high", jpJst(y, m, d, 11, 0)));
  }
  for (const [y, m, d] of RBA_2026) {
    out.push(ev("RBA Rate Decision", "AUD", "high", auAest(y, m, d, 14, 30)));
  }
  return out.filter((e) => e.time >= from && e.time <= to);
}

function canonicalRange(from: number, to: number): EcoEvent[] {
  const a = new Date(from * 1000);
  const b = new Date(to * 1000);
  const months = new Set<string>();
  months.add(`${a.getUTCFullYear()}-${a.getUTCMonth() + 1}`);
  months.add(`${b.getUTCFullYear()}-${b.getUTCMonth() + 1}`);
  const extra = new Date((from - 7 * 86400) * 1000);
  months.add(`${extra.getUTCFullYear()}-${extra.getUTCMonth() + 1}`);
  const monthly: EcoEvent[] = [];
  for (const key of months) {
    const [ys, ms] = key.split("-");
    monthly.push(...monthEvents(Number(ys), Number(ms)));
  }
  const all = [...monthly, ...weeklyEvents(from - 2 * 86400, to + 2 * 86400)];
  const seen = new Set<string>();
  const uniq: EcoEvent[] = [];
  for (const e of all.sort((x, y) => x.time - y.time)) {
    if (e.time < from || e.time > to) continue;
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    uniq.push(e);
  }
  return uniq;
}

function parseImpact(raw: string): NewsImpact {
  const s = raw.toLowerCase();
  if (s.includes("high") || s.includes("red") || s === "3") return "high";
  if (s.includes("low") || s.includes("grey") || s.includes("gray") || s === "1") return "low";
  return "medium";
}

function parseWhen(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  return null;
}

function numish(v: string | null): number | null {
  if (!v) return null;
  const n = Number(String(v).replace(/%/g, "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

export function surpriseOf(event: EcoEvent): NewsSurprise {
  const now = Math.floor(Date.now() / 1000);
  if (now < event.time) return "pending";
  const act = numish(event.actual);
  const fc = numish(event.forecast);
  if (act == null || fc == null) return now < event.time + 1800 ? "pending" : "inline";
  const diff = act - fc;
  if (Math.abs(diff) < 1e-9) return "inline";
  if (DOVISH_UP.test(event.title)) return diff > 0 ? "dovish" : "hawkish";
  if (HAWKISH_UP.test(event.title)) return diff > 0 ? "hawkish" : "dovish";
  return diff > 0 ? "hawkish" : "dovish";
}

export function pairNewsBias(
  pairId: PairId,
  surprise: NewsSurprise,
  currency: string,
): "buy" | "sell" | "neutral" {
  if (surprise === "pending" || surprise === "inline") return "neutral";
  const pair = getPair(pairId);
  const stronger = surprise === "hawkish";
  const base = pair.base === "XAU" ? "XAU" : pair.base;
  const quote = pair.quote;
  if (pair.kind === "metal" || pair.kind === "crypto") {
    if (currency === "USD") return stronger ? "sell" : "buy";
    return "neutral";
  }
  if (currency === base) return stronger ? "buy" : "sell";
  if (currency === quote) return stronger ? "sell" : "buy";
  return "neutral";
}

export function touchesPair(pairId: PairId, currency: string): boolean {
  const p = getPair(pairId);
  if (p.kind === "metal" || p.kind === "crypto") return currency === "USD" || currency === p.base;
  return currency === p.base || currency === p.quote;
}

async function fetchLiveCalendar(): Promise<EcoEvent[] | null> {
  const urls = [
    "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
    "https://cdn-nfs.faireconomy.media/ff_calendar_thisweek.json",
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "LondresSMC/1.0" },
      });
      if (!res.ok) continue;
      const body = (await res.json()) as unknown;
      if (!Array.isArray(body) || body.length < 3) continue;
      const rows: EcoEvent[] = [];
      for (const raw of body) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        const title = String(r.title ?? r.event ?? "").trim();
        const currency = String(r.country ?? r.currency ?? r.ccy ?? "").trim().toUpperCase();
        const time = parseWhen(r.date ?? r.datetime ?? r.time ?? r.timestamp);
        if (!title || !currency || time == null) continue;
        rows.push({
          id: `${currency}|${title}|${time}`,
          title,
          currency,
          country: currency,
          impact: parseImpact(String(r.impact ?? r.volatility ?? "")),
          time,
          forecast: r.forecast != null ? String(r.forecast) : null,
          previous: r.previous != null ? String(r.previous) : null,
          actual: r.actual != null && String(r.actual).trim() ? String(r.actual) : null,
          source: "live",
        });
      }
      if (rows.length > 5) return rows;
    } catch {
      /* next */
    }
  }
  return null;
}

const cache: { at: number; events: EcoEvent[] } = { at: 0, events: [] };

export async function loadCalendar(): Promise<EcoEvent[]> {
  const now = Date.now();
  if (cache.events.length && now - cache.at < 8 * 60 * 1000) return cache.events;
  const from = Math.floor(now / 1000) - 12 * 3600;
  const to = Math.floor(now / 1000) + 8 * 86400;
  const canon = canonicalRange(from, to);
  const live = await fetchLiveCalendar();
  let merged = canon;
  if (live) {
    const byKey = new Map<string, EcoEvent>();
    for (const e of canon) byKey.set(`${e.currency}|${e.title.toLowerCase()}|${Math.floor(e.time / 3600)}`, e);
    for (const e of live) {
      const key = `${e.currency}|${e.title.toLowerCase()}|${Math.floor(e.time / 3600)}`;
      const prev = byKey.get(key);
      if (prev) {
        byKey.set(key, {
          ...prev,
          ...e,
          id: prev.id,
          impact: e.impact === "high" || prev.impact === "high" ? "high" : e.impact,
          source: "live",
        });
      } else if (e.impact !== "low") {
        byKey.set(key, e);
      }
    }
    merged = [...byKey.values()].sort((a, b) => a.time - b.time);
  }
  cache.at = now;
  cache.events = merged;
  return merged;
}

export function eventsForPair(events: EcoEvent[], pairId: PairId): EcoEvent[] {
  return events.filter((e) => touchesPair(pairId, e.currency));
}

export type CalendarItem = EcoEvent & {
  surprise: NewsSurprise;
  pairBias: "buy" | "sell" | "neutral";
  minutesTo: number;
  relevant: boolean;
  blackout: boolean;
};

export function decorateEvent(event: EcoEvent, pairId: PairId, now = Math.floor(Date.now() / 1000)): CalendarItem {
  const surprise = surpriseOf(event);
  const minutesTo = Math.round((event.time - now) / 60);
  return {
    ...event,
    surprise,
    pairBias: pairNewsBias(pairId, surprise, event.currency),
    minutesTo,
    relevant: touchesPair(pairId, event.currency),
    blackout: minutesTo <= 20 && minutesTo >= -5 && surprise === "pending" && event.impact === "high",
  };
}

export function newsTakeForPair(events: EcoEvent[], pairId: PairId, now = Math.floor(Date.now() / 1000)): NewsTake | null {
  const rel = eventsForPair(events, pairId).sort(
    (a, b) => Math.abs(a.time - now) - Math.abs(b.time - now),
  );
  const high = rel.filter((e) => e.impact === "high");
  const focus = high[0] ?? rel[0];
  if (!focus) return null;
  const minutesTo = Math.round((focus.time - now) / 60);
  const surprise = surpriseOf(focus);
  const blackout = minutesTo <= 20 && minutesTo >= -5 && surprise === "pending";
  const pairBias = pairNewsBias(pairId, surprise, focus.currency);
  let note: string;
  if (blackout) {
    note = `Pause ${Math.max(0, minutesTo)} min avant ${focus.title} (${focus.currency}). Pas d'entrée dans le print.`;
  } else if (minutesTo > 20) {
    note = `Prochain high-impact : ${focus.title} ${focus.currency} dans ${minutesTo} min.`;
  } else if (surprise === "hawkish") {
    note = `${focus.title} plus fort que prévu — ${focus.currency} hawkish.`;
  } else if (surprise === "dovish") {
    note = `${focus.title} plus faible que prévu — ${focus.currency} dovish.`;
  } else if (minutesTo < 0) {
    note = `${focus.title} publié. On trade la réaction SMC, pas le chiffre.`;
  } else {
    note = `${focus.title} (${focus.currency}) à surveiller.`;
  }
  return {
    title: focus.title,
    currency: focus.currency,
    impact: focus.impact,
    time: focus.time,
    surprise,
    pairBias,
    blackout,
    minutesTo,
    note,
  };
}

export function formatEventStamp(unix: number): string {
  const d = new Date((unix + 3600) * 1000);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

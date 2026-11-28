import { getPair, type PairId } from "./pairs";
import { expandDailyCloses, synthesizeInterval } from "./synthetic";
import { parseIsoUtc, resampleCandles, type OhlcResponse } from "./ohlc";
import { getTimeframe, type TimeframeId } from "./timeframes";
import { twelveApiKey } from "./twelve.server";
import type { Candle } from "@/lib/smc/types";

type TdValue = {
  datetime: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume?: string;
};

type CacheEntry = { at: number; data: OhlcResponse };
const cache = new Map<string, CacheEntry>();
const TTL_MS = 3 * 60 * 1000;
const FRESH_TTL_MS = 40 * 1000;

function fromTd(values: TdValue[]): Candle[] {
  const rows = values
    .map((v) => ({
      time: parseIsoUtc(v.datetime),
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low),
      close: Number(v.close),
      ...(Number(v.volume) > 0 ? { volume: Number(v.volume) } : {}),
    }))
    .filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close))
    .sort((a, b) => a.time - b.time);
  return rows;
}

async function fetchTwelveData(
  symbol: string,
  interval: string,
  outputsize: number,
): Promise<{ candles: Candle[] | null; error?: string }> {
  const url = new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", interval);
  url.searchParams.set("outputsize", String(outputsize));
  url.searchParams.set("apikey", twelveApiKey());
  url.searchParams.set("timezone", "UTC");
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return { candles: null, error: `Twelve Data HTTP ${res.status}` };
  const body = (await res.json()) as {
    status?: string;
    message?: string;
    values?: TdValue[];
  };
  if (body.status && body.status !== "ok") {
    return { candles: null, error: body.message || "Twelve Data a refusé la requête." };
  }
  if (!body.values?.length) return { candles: null, error: "Twelve Data : série vide." };
  return { candles: fromTd(body.values) };
}

async function fetchFrankfurter(base: string, quote: string): Promise<Candle[] | null> {
  if (base === "XAU" || quote === "XAU" || base === "BTC") return null;
  const end = new Date();
  const start = new Date(end.getTime() - 100 * 86400 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const url = `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=${base}&to=${quote}`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) return null;
  const body = (await res.json()) as { rates?: Record<string, Record<string, number>> };
  if (!body.rates) return null;
  const days = Object.entries(body.rates)
    .map(([day, quotes]) => {
      const close = quotes[quote];
      if (!close) return null;
      const time = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
      return { time, close };
    })
    .filter((x): x is { time: number; close: number } => x !== null)
    .sort((a, b) => a.time - b.time);
  if (days.length < 10) return null;
  return days.map((d) => ({
    time: d.time,
    open: d.close,
    high: d.close,
    low: d.close,
    close: d.close,
  }));
}

function pack(
  pair: PairId,
  timeframe: TimeframeId,
  source: OhlcResponse["source"],
  candles: Candle[],
  warning?: string,
): OhlcResponse {
  return {
    pair,
    timeframe,
    source,
    from: candles[0]?.time ?? 0,
    to: candles[candles.length - 1]?.time ?? 0,
    candles,
    warning,
  };
}

export async function loadOhlc(data: {
  pair: PairId;
  bars?: number;
  fresh?: boolean;
  timeframe?: TimeframeId;
}): Promise<OhlcResponse> {
  const pair = getPair(data.pair);
  const tf = getTimeframe(data.timeframe);
  const bars = Math.min(5000, Math.max(200, data.bars ?? tf.bars));
  const key = `${pair.id}:${tf.id}:${bars}`;
  const ttl = data.fresh ? FRESH_TTL_MS : TTL_MS;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data;

  const now = Math.floor(Date.now() / 1000);
  const from = now - Math.max(20, Math.ceil((bars * tf.seconds) / 86400) + 5) * 86400;
  let warning: string | undefined;

  try {
    const live = await fetchTwelveData(pair.twelvedata, tf.twelvedata, bars);
    if (live.candles && live.candles.length > 40) {
      const payload = pack(pair.id, tf.id, "live", live.candles);
      cache.set(key, { at: Date.now(), data: payload });
      return payload;
    }
    warning = live.error;
  } catch {
    warning = "Twelve Data injoignable.";
  }

  if (tf.seconds > 3600) {
    try {
      const h1 = await fetchTwelveData(
        pair.twelvedata,
        "1h",
        Math.min(5000, bars * Math.ceil(tf.seconds / 3600)),
      );
      if (h1.candles && h1.candles.length > 40) {
        const resampled = resampleCandles(h1.candles, tf.seconds);
        if (resampled.length > 20) {
          const payload = pack(pair.id, tf.id, "live", resampled);
          cache.set(key, { at: Date.now(), data: payload });
          return payload;
        }
      }
      warning = warning ?? h1.error;
    } catch {
      /* fall through */
    }
  }

  if (pair.kind === "fx" && tf.id === "H1") {
    try {
      const daily = await fetchFrankfurter(pair.base, pair.quote);
      if (daily && daily.length > 20) {
        const expanded = expandDailyCloses(
          pair,
          daily.map((c) => ({ time: c.time, close: c.close })),
        );
        if (expanded.length > 200) {
          const payload = pack(pair.id, tf.id, "daily", expanded, warning);
          cache.set(key, { at: Date.now(), data: payload });
          return payload;
        }
      }
    } catch {
      /* fall through */
    }
  }

  const synth = synthesizeInterval(pair, from, now, tf.seconds);
  const payload = pack(
    pair.id,
    tf.id,
    "synthetic",
    synth,
    warning ?? "Flux Twelve Data indisponible — profil de démonstration.",
  );
  cache.set(key, { at: Date.now(), data: payload });
  return payload;
}

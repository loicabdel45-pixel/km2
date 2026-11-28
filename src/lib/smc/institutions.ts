import type { Candle, Fvg, OrderBlock, SmcResult } from "./types";

export type InstStatus = "avant" | "dedans" | "sors" | "trop-tard" | "aucun";

export type InstMap = {
  side: "buy" | "sell";
  status: InstStatus;
  zoneKind: "Order block" | "FVG" | null;
  zoneLow: number | null;
  zoneHigh: number | null;
  entry: number | null;
  theirExit: number | null;
  /** Take profit : juste avant les stops, même si le prix l'a déjà passé. */
  beforeStops: number | null;
  yourExit: number | null;
  buffer: number;
  sl: number | null;
  pool: string | null;
  chochAge: number | null;
  entryOpen: boolean;
  volumes: { label: string; pct: number }[];
  volumeReal: boolean;
  note: string;
};

const NONE: InstMap = {
  side: "buy",
  status: "aucun",
  zoneKind: null,
  zoneLow: null,
  zoneHigh: null,
  entry: null,
  theirExit: null,
  beforeStops: null,
  yourExit: null,
  buffer: 0,
  sl: null,
  pool: null,
  chochAge: null,
  entryOpen: false,
  volumes: [],
  volumeReal: false,
  note: "Pas de zone institutionnelle lisible sur cette unité.",
};

function atr(candles: Candle[]): number {
  const n = candles.length;
  const from = Math.max(0, n - 14);
  let s = 0;
  let c = 0;
  for (let i = from; i < n; i += 1) {
    s += candles[i]!.high - candles[i]!.low;
    c += 1;
  }
  return c ? s / c : 0;
}

function mid(low: number, high: number): number {
  return (low + high) / 2;
}

function fmt(n: number, pip: number): string {
  const digits = pip >= 1 ? 1 : pip >= 0.1 ? 2 : pip >= 0.01 ? 3 : 5;
  return n.toFixed(digits);
}

export function cushion(distance: number, range: number, pip: number): number {
  const raw = Math.max(range * 0.22, pip * 4);
  return Math.min(raw, Math.max(pip * 2, Math.max(distance, pip) * 0.2));
}

export function beforeTheStops(
  side: "buy" | "sell",
  stops: number,
  distance: number,
  range: number,
  pip: number,
): number {
  const buffer = cushion(distance, range, pip);
  return side === "buy" ? stops - buffer : stops + buffer;
}

function candleUnit(c: Candle): number {
  if (c.volume != null && c.volume > 0) return c.volume;
  const span = c.high - c.low;
  return span > 0 ? span : 0;
}

function accumulated(candles: Candle[], low: number, high: number): number {
  if (!(high > low)) return 0;
  let v = 0;
  for (const c of candles) {
    const unit = candleUnit(c);
    if (!(unit > 0)) continue;
    const span = c.high - c.low;
    if (!(span > 0)) {
      if (c.close >= low && c.close <= high) v += unit;
      continue;
    }
    const overlap = Math.min(c.high, high) - Math.max(c.low, low);
    if (overlap > 0) v += unit * (overlap / span);
  }
  return v;
}

function withVolume(
  map: Omit<InstMap, "volumes" | "volumeReal">,
  candles: Candle[],
  analysis: SmcResult,
  pip: number,
): InstMap {
  const total = candles.reduce((s, c) => s + candleUnit(c), 0);
  const volumeReal = candles.some((c) => (c.volume ?? 0) > 0);
  const range = atr(candles);
  const band = Math.max(range * 0.15, pip * 3);
  const rows: { label: string; pct: number }[] = [];
  const push = (label: string, low: number | null, high: number | null) => {
    if (low == null || high == null || !(high > low) || !(total > 0)) return;
    const pct = (accumulated(candles, Math.min(low, high), Math.max(low, high)) / total) * 100;
    rows.push({ label, pct: Math.round(pct * 10) / 10 });
  };
  if (map.zoneLow != null && map.zoneHigh != null) push(map.zoneKind ?? "Entrée", map.zoneLow, map.zoneHigh);
  if (map.beforeStops != null) push("Avant les stops", map.beforeStops - band, map.beforeStops + band);
  if (map.theirExit != null) push("Stops", map.theirExit - band * 0.4, map.theirExit + band * 0.4);
  const eq = analysis.fib.z50;
  if (eq != null) push("Équilibre 50%", eq - band, eq + band);
  const hi = analysis.fib.swingHigh;
  const lo = analysis.fib.swingLow;
  if (hi != null && lo != null && hi > lo) {
    const midPx = (hi + lo) / 2;
    push(map.side === "buy" ? "Discount" : "Premium", map.side === "buy" ? lo : midPx, map.side === "buy" ? midPx : hi);
  }
  return { ...map, volumes: rows, volumeReal };
}

/**
 * Où les institutions se positionnent, et le prix où sortir avant leurs stops.
 */
export function mapInstitutions(candles: Candle[], analysis: SmcResult, pip = 0.0001): InstMap {
  const last = candles[candles.length - 1];
  const cur = analysis.current;
  if (!last || !cur) return NONE;

  const price = last.close;
  const range = atr(candles);
  if (!(range > 0)) return NONE;

  const lastChoch = [...analysis.structureEvents].reverse().find((e) => e.type === "choch");
  const chochAge = lastChoch ? candles.length - 1 - lastChoch.barIndex : null;
  const side: "buy" | "sell" | "flat" =
    chochAge != null && chochAge <= 12 && lastChoch
      ? lastChoch.side === "bull"
        ? "buy"
        : "sell"
      : cur.structure === "bull"
        ? "buy"
        : cur.structure === "bear"
          ? "sell"
          : "flat";
  if (side === "flat") {
    return withVolume(
      { ...NONE, note: "Pas de biais. Les institutions n'ont pas encore choisi un côté." },
      candles,
      analysis,
      pip,
    );
  }

  const eq = analysis.fib.z50;
  const buy = side === "buy";
  const obs = analysis.orderBlocks.filter((o) => !o.mitigated && o.type === (buy ? "bull" : "bear"));
  const fvgs = analysis.fvgs.filter((f) => !f.filled && f.type === (buy ? "bull" : "bear"));
  const zoneOk = (low: number, high: number) => {
    const m = mid(low, high);
    if (eq == null) return true;
    return buy ? m <= eq : m >= eq;
  };
  const candidates: { low: number; high: number; kind: "Order block" | "FVG" }[] = [
    ...obs.filter((o: OrderBlock) => zoneOk(o.bottom, o.top)).map((o) => ({
      low: o.bottom,
      high: o.top,
      kind: "Order block" as const,
    })),
    ...fvgs.filter((f: Fvg) => zoneOk(f.bottom, f.top)).map((f) => ({
      low: f.bottom,
      high: f.top,
      kind: "FVG" as const,
    })),
  ].filter((z) => Math.abs(mid(z.low, z.high) - price) <= range * 4);
  candidates.sort((a, b) => Math.abs(mid(a.low, a.high) - price) - Math.abs(mid(b.low, b.high) - price));
  const zone = candidates[0] ?? null;

  const above = analysis.liquidity.filter((p) =>
    buy ? p.type === "bsl" && p.price > price : p.type === "ssl" && p.price < price,
  );
  const intact = above.filter((p) => !p.swept);
  const equal = intact.filter((p) => p.equal).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
  const nearest = [...intact].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
  const pool = equal[0] ?? nearest[0] ?? null;

  const day = 86_400;
  const today = Math.floor(last.time / day);
  let dayExtreme: number | null = null;
  for (const c of candles) {
    if (Math.floor(c.time / day) !== today - 1) continue;
    dayExtreme = buy ? Math.max(dayExtreme ?? c.high, c.high) : Math.min(dayExtreme ?? c.low, c.low);
  }
  const dayOk =
    dayExtreme != null && (buy ? dayExtreme > price + pip : dayExtreme < price - pip) ? dayExtreme : null;
  const swing = buy ? analysis.fib.swingHigh : analysis.fib.swingLow;
  const swingOk = swing != null && (buy ? swing > price : swing < price) ? swing : null;
  const theirExit = pool?.price ?? dayOk ?? swingOk;

  const poolNameOf = (priceLevel: number, swept: boolean) => {
    if (swept) return buy ? "plus hauts égaux déjà pris" : "plus bas égaux déjà pris";
    if (pool?.equal && pool.price === priceLevel) return buy ? "plus hauts égaux (BSL)" : "plus bas égaux (SSL)";
    if (pool && pool.price === priceLevel) return buy ? "plus haut externe" : "plus bas externe";
    if (dayOk != null && priceLevel === dayOk) return buy ? "plus haut de la veille" : "plus bas de la veille";
    return buy ? "plus haut du swing" : "plus bas du swing";
  };

  const stops = theirExit ?? above.filter((p) => p.swept).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))[0]?.price ?? null;
  if (stops == null) {
    return withVolume(
      {
        ...NONE,
        side,
        chochAge,
        zoneKind: zone?.kind ?? null,
        zoneLow: zone?.low ?? null,
        zoneHigh: zone?.high ?? null,
        entry: zone ? mid(zone.low, zone.high) : null,
        note: buy
          ? "Pas de liquidité au-dessus. Pas de niveau de stops à afficher."
          : "Pas de liquidité en dessous. Pas de niveau de stops à afficher.",
      },
      candles,
      analysis,
      pip,
    );
  }

  const sweptTarget = theirExit == null;
  const distance = Math.abs(stops - price);
  const beforeStops = beforeTheStops(side, stops, distance, range, pip);
  const squeezed = buy ? beforeStops <= price : beforeStops >= price;
  const yourExit = squeezed ? price : beforeStops;
  const entry = zone ? (price >= zone.low && price <= zone.high ? price : mid(zone.low, zone.high)) : null;
  const sl = zone ? (buy ? zone.low - range * 0.15 : zone.high + range * 0.15) : null;
  const passedThem = buy ? price >= stops : price <= stops;
  const inZone = !!zone && price >= zone.low && price <= zone.high;
  const entryOpen = chochAge != null && chochAge <= 3 && !!zone && !squeezed && !passedThem;

  let status: InstStatus = "avant";
  if (passedThem || sweptTarget) status = "trop-tard";
  else if (squeezed) status = "sors";
  else if (inZone) status = "dedans";

  const poolName = poolNameOf(stops, sweptTarget);
  const note =
    status === "trop-tard"
      ? `Stops à ${fmt(stops, pip)}, déjà pris. Le niveau d'avant était ${fmt(beforeStops, pip)}.`
      : status === "sors"
        ? `Sors maintenant. Les stops sont à ${fmt(stops, pip)}, ton niveau ${fmt(beforeStops, pip)} est touché.`
        : `Stops à ${fmt(stops, pip)} (${poolName}). Tu sors avant, à ${fmt(beforeStops, pip)}.`;

  return withVolume(
    {
      side,
      status,
      zoneKind: zone?.kind ?? null,
      zoneLow: zone?.low ?? null,
      zoneHigh: zone?.high ?? null,
      entry,
      theirExit: stops,
      beforeStops,
      yourExit,
      buffer: Math.abs(stops - beforeStops),
      sl,
      pool: poolName,
      chochAge,
      entryOpen,
      note,
    },
    candles,
    analysis,
    pip,
  );
}

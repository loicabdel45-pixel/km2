import { getOhlc } from "@/lib/market/get-ohlc";
import { getTimeframe, MTF_FAST, MTF_STACK, type TimeframeId } from "@/lib/market/timeframes";
import type { PairId } from "@/lib/market/pairs";
import type { Candle } from "@/lib/smc/types";
import { fillPacks, type CandlePacks } from "./mtf";

export async function fetchMtfPacks(
  pair: PairId,
  _chartTf: TimeframeId,
  fresh: boolean,
  full = true,
): Promise<CandlePacks> {
  const ids = full ? MTF_STACK : MTF_FAST;
  const rows = await Promise.all(
    ids.map(async (tf) => {
      const info = getTimeframe(tf);
      try {
        const pack = await getOhlc({ data: { pair, timeframe: tf, bars: info.bars, fresh } });
        return [tf, pack.candles] as const;
      } catch {
        return [tf, [] as Candle[]] as const;
      }
    }),
  );
  const packs: CandlePacks = {};
  for (const [tf, candles] of rows) {
    if (candles.length) packs[tf] = candles;
  }
  return fillPacks(packs);
}

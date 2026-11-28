import type { Candle, Setup, SmcConfig } from "@/lib/smc/types";
import { killzoneAt, killzoneLabel, type IctState } from "@/lib/smc/ict";
import { isInSession } from "@/lib/smc/time";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { NewsTake } from "@/lib/news/calendar";
import { runIct } from "./infil";
import { runMtf, type CandlePacks } from "./mtf";
import type { NewsMode, RobotReport, RobotStrategyId } from "./types";

export function runRobot(
  candles: Candle[],
  config: SmcConfig,
  pair: PairId,
  timeframe: TimeframeId,
  news: NewsTake | null = null,
  _strategy: RobotStrategyId = "ict",
  opts?: { newsMode?: NewsMode; trend?: { newsMode?: NewsMode }; allowShort?: boolean; packs?: CandlePacks },
): RobotReport {
  const newsMode = opts?.newsMode ?? opts?.trend?.newsMode ?? "avoid";
  if (opts?.packs && Object.keys(opts.packs).length >= 1) {
    return runMtf(opts.packs, config, pair, timeframe, news, { newsMode });
  }
  return runIct(candles, config, pair, timeframe, news, { newsMode });
}

export { isInSession, killzoneAt, killzoneLabel };
export type { IctState, Setup };

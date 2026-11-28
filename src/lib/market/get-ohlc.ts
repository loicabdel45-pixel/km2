import { createServerFn } from "@tanstack/react-start";
import type { PairId } from "./pairs";
import type { TimeframeId } from "./timeframes";
import type { OhlcResponse } from "./ohlc";

export const getOhlc = createServerFn({ method: "POST" })
  .validator((input: { pair: PairId; bars?: number; fresh?: boolean; timeframe?: TimeframeId }) => input)
  .handler(async ({ data }): Promise<OhlcResponse> => {
    const { loadOhlc } = await import("./ohlc-load.server");
    return loadOhlc(data);
  });

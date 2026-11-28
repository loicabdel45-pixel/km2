import { loadOhlc } from "@/lib/market/ohlc-load.server";
import { PAIRS, type PairId } from "@/lib/market/pairs";
import { getTimeframe, MTF_FAST, type TimeframeId } from "@/lib/market/timeframes";
import { DEFAULT_SMC_CONFIG } from "@/lib/smc/types";
import { runRobot } from "@/lib/robot/run";
import { fillPacks, type CandlePacks } from "@/lib/robot/mtf";
import type { RobotStrategyId } from "@/lib/robot/types";
import { loadCalendar, newsTakeForPair } from "@/lib/news/calendar";
import { formatRobotTelegram } from "@/lib/telegram/format";
import { deliverTelegram } from "@/lib/telegram/api";
import { logPush, markSent, readBridge, wasSent } from "./bridge.server";

let lastRun = 0;
const MIN_GAP_MS = 25_000;

function isOpportunity(kind: string, hasSetup: boolean, aligned?: boolean): boolean {
  return kind === "trade" && hasSetup && aligned !== false;
}

export async function claimPush(input: {
  fingerprint: string;
  token: string;
  chatId: string;
  text: string;
  pair: string;
  headline: string;
}): Promise<{ ok: true; sent: boolean; skipped?: string } | { ok: false; sent: false; error: string }> {
  const fp = `push|${input.fingerprint}`;
  try {
    if (await wasSent(fp)) return { ok: true, sent: false, skipped: "dup" };
  } catch {
    /* no db — still send */
  }
  const res = await deliverTelegram(input.token, input.chatId, input.text);
  if (!res.ok) {
    await logPush(input.pair, input.headline, "error", res.error);
    return { ok: false, sent: false, error: res.error };
  }
  try {
    await markSent(fp);
  } catch {
    /* ignore */
  }
  await logPush(input.pair, input.headline, "sent");
  return { ok: true, sent: true };
}

export async function runPushScan(opts?: {
  pair?: PairId;
  timeframe?: TimeframeId;
  token?: string;
  chatId?: string;
  strategy?: RobotStrategyId;
}): Promise<{
  ok: boolean;
  sent: number;
  skipped: string;
  headline?: string;
  error?: string;
}> {
  const now = Date.now();
  if (now - lastRun < MIN_GAP_MS && !opts?.token) {
    return { ok: true, sent: 0, skipped: "rate" };
  }
  lastRun = now;

  const stored = await readBridge();
  const token = opts?.token ?? stored?.token ?? "";
  const chatId = opts?.chatId ?? stored?.chatId ?? "";
  const timeframe = opts?.timeframe ?? stored?.timeframe ?? "H1";
  if (!token || !chatId) {
    return { ok: false, sent: 0, skipped: "no-bridge", error: "Telegram 24h non armé." };
  }

  const config = { ...DEFAULT_SMC_CONFIG };
  const pairs = opts?.pair ? [opts.pair] : PAIRS.map((p) => p.id);
  let sent = 0;
  let headline = "";

  try {
    const events = await loadCalendar().catch(() => []);
    for (const pair of pairs) {
      const ids = MTF_FAST;
      const raw: CandlePacks = {};
      for (const tf of ids) {
        const pack = await loadOhlc({ pair, timeframe: tf, bars: getTimeframe(tf).bars, fresh: true });
        if (pack.candles.length) raw[tf] = pack.candles;
      }
      const packs = fillPacks(raw);
      const primary = packs[timeframe] ?? Object.values(packs)[0] ?? [];
      const news = newsTakeForPair(events, pair);
      const report = runRobot(primary, config, pair, timeframe, news, "ict", {
        newsMode: "avoid",
        packs,
      });
      if (!isOpportunity(report.kind, report.setup != null, report.mtf?.aligned)) continue;
      const text = formatRobotTelegram(report, config.sessionStart, config.sessionEnd, news);
      const res = await claimPush({
        fingerprint: report.fingerprint,
        token,
        chatId,
        text,
        pair,
        headline: report.headline,
      });
      if (!res.ok) continue;
      if (res.sent) {
        sent += 1;
        headline = report.headline;
      }
    }
    return {
      ok: true,
      sent,
      skipped: sent ? "" : "no-setup",
      headline: headline || "Veille 24h — aucune opportunité ce tour.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "scan";
    return { ok: false, sent, skipped: "crash", error: msg };
  }
}

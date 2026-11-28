import type { Setup } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { RobotReport } from "@/lib/robot/types";
import { sendTelegramMessage } from "@/lib/telegram/api";
import {
  formatRobotTelegram,
  formatTelegramAlert,
  formatTestMessage,
  setupAlertKey,
} from "@/lib/telegram/format";
import { useAppStore } from "@/lib/store";

export async function dispatchTelegramSetup(input: {
  pair: PairId;
  setup: Setup;
  token: string;
  chatId: string;
  sessionStart: number;
  sessionEnd: number;
  timeframe?: TimeframeId;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const text = formatTelegramAlert(
    input.pair,
    input.setup,
    input.sessionStart,
    input.sessionEnd,
    input.timeframe ?? "H1",
  );
  const result = await sendTelegramMessage({
    data: { token: input.token, chatId: input.chatId, text },
  });
  const key = setupAlertKey(input.pair, input.setup, input.timeframe);
  if (result.ok) {
    useAppStore.getState().markAlertSent(key);
    useAppStore.getState().logAlert({
      pair: input.pair,
      side: input.setup.side,
      grade: input.setup.grade,
      entry: input.setup.entry,
      sl: input.setup.sl,
      tp: input.setup.tp,
      status: "sent",
    });
    return { ok: true };
  }
  useAppStore.getState().logAlert({
    pair: input.pair,
    side: input.setup.side,
    grade: input.setup.grade,
    entry: input.setup.entry,
    sl: input.setup.sl,
    tp: input.setup.tp,
    status: "error",
    error: result.error,
  });
  useAppStore.getState().patchTelegram({ lastError: result.error });
  return { ok: false, error: result.error };
}

export async function dispatchRobotTelegram(input: {
  report: RobotReport;
  token: string;
  chatId: string;
  sessionStart: number;
  sessionEnd: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const text = formatRobotTelegram(
    input.report,
    input.sessionStart,
    input.sessionEnd,
    input.report.news,
  );
  const result = await sendTelegramMessage({
    data: { token: input.token, chatId: input.chatId, text },
  });
  if (result.ok) {
    useAppStore.getState().patchTelegram({ lastError: null });
    if (input.report.setup) {
      useAppStore.getState().markAlertSent(
        setupAlertKey(input.report.pair, input.report.setup, input.report.timeframe),
      );
    }
    useAppStore.getState().logAlert({
      pair: input.report.pair,
      side: input.report.setup?.side ?? (input.report.ict.bias === "bear" ? "sell" : "buy"),
      grade: input.report.kind === "trade" ? "A+++" : "A++",
      entry: input.report.setup?.entry ?? 0,
      sl: input.report.setup?.sl ?? 0,
      tp: input.report.setup?.tp ?? 0,
      status: "sent",
    });
    return { ok: true };
  }
  useAppStore.getState().patchTelegram({ lastError: result.error });
  return { ok: false, error: result.error };
}

export async function dispatchTelegramTest(input: {
  token: string;
  chatId: string;
  botName: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await sendTelegramMessage({
    data: {
      token: input.token,
      chatId: input.chatId,
      text: formatTestMessage(input.botName),
    },
  });
  if (result.ok) {
    useAppStore.getState().patchTelegram({ lastError: null });
    return { ok: true };
  }
  useAppStore.getState().patchTelegram({ lastError: result.error });
  return { ok: false, error: result.error };
}

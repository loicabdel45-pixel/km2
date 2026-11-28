import { createServerFn } from "@tanstack/react-start";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { RobotStrategyId } from "@/lib/robot/types";

export const lockTelegram = createServerFn({ method: "POST" })
  .validator(
    (input: { token: string; chatId?: string; pair: PairId; timeframe: TimeframeId }) => input,
  )
  .handler(async ({ data }) => {
    const { resolveTelegramTarget, deliverTelegram } = await import("@/lib/telegram/api");
    const { writeBridge } = await import("./bridge.server");
    const found = await resolveTelegramTarget(data.token, data.chatId);
    if (!found.ok) return found;
    try {
      await writeBridge({
        token: data.token.trim(),
        chatId: found.chatId,
        pair: data.pair,
        timeframe: data.timeframe,
        enabled: true,
        strategy: "ict",
      });
    } catch {
      return {
        ok: false as const,
        error: "Le token est bon, mais le serveur n'a pas pu le verrouiller. Réessaie.",
      };
    }
    const ping = await deliverTelegram(
      data.token.trim(),
      found.chatId,
      "<b>Bot verrouillé</b>\nLes positions ICT partent ici même si l'application est fermée.\nTicket MT5 : BUY ou SELL, entrée, SL, TP — à copier dans Nouvel ordre.",
    );
    return {
      ok: true as const,
      username: found.username,
      chatId: found.chatId,
      chatTitle: found.chatTitle,
      confirmed: ping.ok,
      confirmError: ping.ok ? undefined : ping.error,
    };
  });

export const unlockTelegram = createServerFn({ method: "POST" })
  .validator((input: { token?: string; chatId?: string } | undefined) => input ?? {})
  .handler(async ({ data }) => {
    const { writeBridge, readBridgeRaw } = await import("./bridge.server");
    const current = await readBridgeRaw();
    const token = (data.token || current?.token || "").trim();
    const chatId = (data.chatId || current?.chatId || "").trim();
    if (!token || !chatId) return { ok: true as const, locked: false as const };
    try {
      await writeBridge({
        token,
        chatId,
        pair: current?.pair ?? "XAUUSD",
        timeframe: current?.timeframe ?? "H1",
        enabled: false,
        strategy: "ict",
      });
    } catch {
      return { ok: false as const, error: "Impossible de couper le verrou serveur." };
    }
    return { ok: true as const, locked: false as const };
  });

export const pushLockStatus = createServerFn({ method: "POST" })
  .validator((input: unknown) => input ?? {})
  .handler(async () => {
    const { readBridgeRaw } = await import("./bridge.server");
    const row = await readBridgeRaw();
    if (!row?.token || !row.chatId) {
      return { ok: true as const, locked: false, chatTail: "", hasBot: false };
    }
    const id = row.chatId;
    return {
      ok: true as const,
      locked: row.enabled,
      chatTail: id.length > 4 ? id.slice(-4) : id,
      hasBot: true,
    };
  });

export const savePushBridge = createServerFn({ method: "POST" })
  .validator(
    (input: {
      token: string;
      chatId: string;
      pair: PairId;
      timeframe: TimeframeId;
      enabled: boolean;
      strategy?: RobotStrategyId;
    }) => input,
  )
  .handler(async ({ data }) => {
    const { writeBridge } = await import("./bridge.server");
    await writeBridge({
      token: data.token.trim(),
      chatId: data.chatId.trim(),
      pair: data.pair,
      timeframe: data.timeframe,
      enabled: data.enabled,
      strategy: "ict",
    });
    return { ok: true as const };
  });

export const triggerPushScan = createServerFn({ method: "POST" })
  .validator(
    (
      input:
        | {
            token?: string;
            chatId?: string;
            pair?: PairId;
            timeframe?: TimeframeId;
            strategy?: RobotStrategyId;
          }
        | undefined,
    ) => input ?? {},
  )
  .handler(async ({ data }) => {
    const { runPushScan } = await import("./scan.server");
    return runPushScan(data);
  });

export const claimAndSend = createServerFn({ method: "POST" })
  .validator(
    (input: {
      fingerprint: string;
      token: string;
      chatId: string;
      text: string;
      pair: string;
      headline: string;
    }) => input,
  )
  .handler(async ({ data }) => {
    const { claimPush } = await import("./scan.server");
    return claimPush(data);
  });

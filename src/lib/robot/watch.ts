import { useEffect, useRef } from "react";
import { PAIRS } from "@/lib/market/pairs";
import { mtfLadder } from "@/lib/market/timeframes";
import { runRobot } from "@/lib/robot/run";
import { fetchMtfPacks } from "@/lib/robot/load-mtf";
import { formatRobotTelegram } from "@/lib/telegram/format";
import { getNewsTake } from "@/lib/news/get-news";
import { savePushBridge, claimAndSend, triggerPushScan } from "@/lib/push/client";
import { useAppStore } from "@/lib/store";
import type { PairId } from "@/lib/market/pairs";
import type { RobotReport } from "@/lib/robot/types";

const cooldown = new Map<string, number>();
const lastFp = new Map<string, string>();
const COOLDOWN_MS = 2 * 60 * 1000;
const SCAN_GAP_MS = 18_000;
const SERVER_HEARTBEAT_MS = 90_000;
let rot = 0;
let lastTick = 0;
let lastHeartbeat = 0;

function credentialsOn(state: ReturnType<typeof useAppStore.getState>): boolean {
  return state.telegram.token.trim().length > 0 && state.telegram.chatId.trim().length > 0;
}

function actionable(report: RobotReport): boolean {
  return report.kind === "trade" && report.setup != null && report.mtf?.aligned !== false;
}

async function sendReport(report: RobotReport) {
  const state = useAppStore.getState();
  const text = formatRobotTelegram(
    report,
    state.config.sessionStart,
    state.config.sessionEnd,
    report.news,
  );
  const res = await claimAndSend({
    data: {
      fingerprint: report.fingerprint,
      token: state.telegram.token,
      chatId: state.telegram.chatId,
      text,
      pair: report.pair,
      headline: report.headline,
    },
  });
  if (!res.ok) {
    useAppStore.getState().patchTelegram({ lastError: res.error });
    return false;
  }
  if (res.sent) useAppStore.getState().patchTelegram({ lastError: null });
  return res.sent;
}

async function scanPair(pair: PairId, selected: boolean) {
  const state = useAppStore.getState();
  const robot = state.robot;
  if (!robot.enabled) return;
  const timeframe = state.timeframe;
  const config = state.config;

  const [packs, news] = await Promise.all([
    fetchMtfPacks(pair, timeframe, selected, selected),
    getNewsTake({ data: { pair } }).catch(() => null),
  ]);
  const primary = packs[timeframe] ?? packs[mtfLadder(timeframe).entry] ?? Object.values(packs)[0] ?? [];
  const report = runRobot(primary, config, pair, timeframe, news, "ict", {
    newsMode: robot.newsMode,
    packs,
  });

  const fpKey = `${pair}|mtf`;
  const armed = credentialsOn(state) && robot.autoSend;
  const shouldSend =
    armed &&
    actionable(report) &&
    report.fingerprint !== lastFp.get(fpKey);

  let sent = false;
  if (shouldSend) {
    const lastTry = cooldown.get(report.fingerprint) ?? 0;
    if (Date.now() - lastTry >= COOLDOWN_MS) {
      cooldown.set(report.fingerprint, Date.now());
      lastFp.set(fpKey, report.fingerprint);
      sent = await sendReport(report);
    }
  }

  if (selected || sent || report.kind === "trade" || report.kind === "prep") {
    useAppStore.getState().pushReport({ ...report, sent });
  }
  if (
    selected &&
    robot.autoTf &&
    report.kind === "trade" &&
    report.mtf?.entry &&
    report.mtf.entry !== timeframe
  ) {
    useAppStore.getState().setTimeframe(report.mtf.entry);
  }
  useAppStore.getState().patchRobot({ lastScanAt: Date.now() });
  useAppStore.getState().patchTelegram({ lastScanAt: Date.now() });
}

async function scanOnce() {
  const state = useAppStore.getState();
  if (!state.hydrated) return;
  const robot = state.robot;
  if (!robot.enabled) return;

  const selected = state.pair;
  const ids = PAIRS.map((p) => p.id);
  const extras: PairId[] = [];
  for (let i = 0; i < 3; i += 1) {
    const id = ids[rot % ids.length]!;
    rot += 1;
    if (id !== selected && !extras.includes(id)) extras.push(id);
  }
  const targets = [selected, ...extras];

  for (const p of targets) {
    try {
      await scanPair(p, p === selected);
    } catch {
      useAppStore.getState().patchRobot({ lastScanAt: Date.now() });
    }
  }
}

async function syncBridge() {
  const s = useAppStore.getState();
  const token = s.telegram.token.trim();
  const chatId = s.telegram.chatId.trim();
  if (!token || !chatId || !s.telegram.enabled) return;
  try {
    await savePushBridge({
      data: {
        token,
        chatId,
        pair: s.pair,
        timeframe: s.timeframe,
        enabled: true,
        strategy: "ict",
      },
    });
  } catch {
    /* local preview without DB is fine */
  }
}

async function heartbeat() {
  const s = useAppStore.getState();
  if (!s.robot.enabled || !s.robot.autoSend || !credentialsOn(s)) return;
  try {
    await triggerPushScan({
      data: {
        token: s.telegram.token,
        chatId: s.telegram.chatId,
        timeframe: s.timeframe,
        strategy: "ict",
      },
    });
  } catch {
    /* cron path is the backup */
  }
}

export function useRobotWatch() {
  const hydrated = useAppStore((s) => s.hydrated);
  const enabled = useAppStore((s) => s.robot.enabled);
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const autoSend = useAppStore((s) => s.robot.autoSend);
  const tgToken = useAppStore((s) => s.telegram.token);
  const tgChat = useAppStore((s) => s.telegram.chatId);
  const busy = useRef(false);

  useEffect(() => {
    if (!hydrated) return;
    void syncBridge();
  }, [hydrated, enabled, autoSend, tgToken, tgChat, pair, timeframe]);

  useEffect(() => {
    if (!hydrated || !enabled) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled || busy.current) return;
      if (!useAppStore.getState().robot.enabled) return;
      busy.current = true;
      lastTick = Date.now();
      try {
        await scanOnce();
        if (Date.now() - lastHeartbeat >= SERVER_HEARTBEAT_MS) {
          lastHeartbeat = Date.now();
          await heartbeat();
        }
      } finally {
        busy.current = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => {
      if (Date.now() - lastTick < SCAN_GAP_MS - 1500) return;
      void tick();
    }, 6_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hydrated, enabled, pair, timeframe]);
}

export function useTelegramWatch() {
  useRobotWatch();
}

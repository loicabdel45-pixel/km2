import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SMC_CONFIG, type SmcConfig, type SetupGrade, type SetupSide } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { RobotReport, RobotStrategyId } from "@/lib/robot/types";
import type { NewsMode } from "@/lib/robot/types";

export type JournalEntry = {
  id: string;
  createdAt: number;
  pair: PairId;
  side: "buy" | "sell";
  grade: "A+++" | "A++";
  time: number;
  entry: number;
  sl: number;
  tp: number;
  note: string;
  result?: "win" | "loss" | "be" | "open";
};

export type TelegramGradeFilter = "a3" | "a2a3";

export type AlertLogEntry = {
  id: string;
  at: number;
  pair: PairId;
  side: SetupSide;
  grade: SetupGrade;
  entry: number;
  sl: number;
  tp: number;
  status: "sent" | "error";
  error?: string;
};

export type TelegramSettings = {
  token: string;
  chatId: string;
  botName: string;
  enabled: boolean;
  grades: TelegramGradeFilter;
  sentKeys: string[];
  log: AlertLogEntry[];
  lastScanAt: number | null;
  lastError: string | null;
};

export const DEFAULT_TELEGRAM: TelegramSettings = {
  token: "",
  chatId: "",
  botName: "",
  enabled: false,
  grades: "a3",
  sentKeys: [],
  log: [],
  lastScanAt: null,
  lastError: null,
};

export type RobotSettings = {
  enabled: boolean;
  autoSend: boolean;
  offSession: boolean;
  strategy: RobotStrategyId;
  newsMode: NewsMode;
  allowShort: boolean;
  autoTf: boolean;
  lastFingerprint: string;
  lastReport: RobotReport | null;
  log: RobotReport[];
  lastScanAt: number | null;
};

export const DEFAULT_ROBOT: RobotSettings = {
  enabled: true,
  autoSend: true,
  offSession: true,
  strategy: "ict",
  newsMode: "avoid",
  allowShort: true,
  autoTf: true,
  lastFingerprint: "",
  lastReport: null,
  log: [],
  lastScanAt: null,
};

type AppState = {
  pair: PairId;
  timeframe: TimeframeId;
  config: SmcConfig;
  hydrated: boolean;
  setHydrated: (v: boolean) => void;
  setPair: (pair: PairId) => void;
  setTimeframe: (tf: TimeframeId) => void;
  setSession: (start: number, end: number) => void;
  setPivot: (n: number) => void;
  journal: JournalEntry[];
  addJournal: (e: Omit<JournalEntry, "id" | "createdAt">) => void;
  updateJournal: (id: string, patch: Partial<JournalEntry>) => void;
  removeJournal: (id: string) => void;
  telegram: TelegramSettings;
  patchTelegram: (patch: Partial<TelegramSettings>) => void;
  markAlertSent: (key: string) => void;
  logAlert: (e: Omit<AlertLogEntry, "id" | "at">) => void;
  clearAlertLog: () => void;
  robot: RobotSettings;
  patchRobot: (patch: Partial<RobotSettings>) => void;
  pushReport: (report: RobotReport) => void;
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      pair: "XAUUSD",
      timeframe: "H1",
      config: { ...DEFAULT_SMC_CONFIG },
      hydrated: false,
      setHydrated: (hydrated) => set({ hydrated }),
      setPair: (pair) => set({ pair }),
      setTimeframe: (timeframe) => set({ timeframe }),
      setSession: (sessionStart, sessionEnd) =>
        set((s) => ({ config: { ...s.config, sessionStart, sessionEnd } })),
      setPivot: (pivotLeft) =>
        set((s) => ({
          config: { ...s.config, pivotLeft, pivotRight: pivotLeft },
        })),
      journal: [],
      addJournal: (e) =>
        set((s) => ({
          journal: [
            {
              ...e,
              id: `${e.time}-${e.pair}-${Math.random().toString(36).slice(2, 7)}`,
              createdAt: Date.now(),
            },
            ...s.journal,
          ].slice(0, 200),
        })),
      updateJournal: (id, patch) =>
        set((s) => ({
          journal: s.journal.map((j) => (j.id === id ? { ...j, ...patch } : j)),
        })),
      removeJournal: (id) =>
        set((s) => ({ journal: s.journal.filter((j) => j.id !== id) })),
      telegram: { ...DEFAULT_TELEGRAM },
      patchTelegram: (patch) =>
        set((s) => ({ telegram: { ...s.telegram, ...patch } })),
      markAlertSent: (key) =>
        set((s) => ({
          telegram: {
            ...s.telegram,
            sentKeys: [key, ...s.telegram.sentKeys.filter((k) => k !== key)].slice(0, 400),
            lastError: null,
          },
        })),
      logAlert: (e) =>
        set((s) => ({
          telegram: {
            ...s.telegram,
            log: [
              {
                ...e,
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                at: Date.now(),
              },
              ...s.telegram.log,
            ].slice(0, 60),
          },
        })),
      clearAlertLog: () =>
        set((s) => ({ telegram: { ...s.telegram, log: [] } })),
      robot: { ...DEFAULT_ROBOT },
      patchRobot: (patch) =>
        set((s) => ({ robot: { ...s.robot, ...patch } })),
      pushReport: (report) =>
        set((s) => {
          const robot = {
            ...s.robot,
            lastReport: report,
            lastFingerprint: report.fingerprint,
            lastScanAt: report.at,
            log: [report, ...s.robot.log].slice(0, 40),
          };
          if (report.kind !== "trade" || !report.setup) return { robot };
          const setup = report.setup;
          const dup = s.journal.some(
            (j) => j.pair === report.pair && j.time === setup.time && j.side === setup.side,
          );
          if (dup) return { robot };
          return {
            robot,
            journal: [
              {
                id: `${setup.time}-${report.pair}-${Math.random().toString(36).slice(2, 7)}`,
                createdAt: Date.now(),
                pair: report.pair,
                side: setup.side,
                grade: setup.grade,
                time: setup.time,
                entry: setup.entry,
                sl: setup.sl,
                tp: setup.tp,
                note: `Live MT5 · ${report.headline}`,
                result: "open" as const,
              },
              ...s.journal,
            ].slice(0, 200),
          };
        }),
    }),
    {
      name: "londres-smc",
      skipHydration: true,
      partialize: (s) => ({
        pair: s.pair,
        timeframe: s.timeframe,
        config: s.config,
        journal: s.journal,
        telegram: s.telegram,
        robot: {
          enabled: s.robot.enabled,
          autoSend: s.robot.autoSend,
          offSession: s.robot.offSession,
          strategy: s.robot.strategy,
          newsMode: s.robot.newsMode,
          allowShort: s.robot.allowShort,
          autoTf: s.robot.autoTf,
          lastFingerprint: s.robot.lastFingerprint,
          lastReport: s.robot.lastReport,
          log: s.robot.log.slice(0, 20),
          lastScanAt: s.robot.lastScanAt,
        },
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        return {
          ...current,
          pair:
            p.pair === "XAUUSD" || p.pair === "BTCUSD" || p.pair === "GBPUSD" ? p.pair : "XAUUSD",
          timeframe: p.timeframe ?? current.timeframe,
          config: { ...DEFAULT_SMC_CONFIG, ...p.config },
          journal: Array.isArray(p.journal) ? p.journal : current.journal,
          telegram: {
            ...DEFAULT_TELEGRAM,
            ...p.telegram,
            sentKeys: p.telegram?.sentKeys ?? [],
            log: p.telegram?.log ?? [],
          },
          robot: {
            ...DEFAULT_ROBOT,
            ...p.robot,
            strategy: "ict",
            autoSend: p.robot?.autoSend !== false,
            offSession: true,
            allowShort: p.robot?.allowShort !== false,
            autoTf: p.robot?.autoTf !== false,
            newsMode:
              p.robot?.newsMode === "breakout" || p.robot?.newsMode === "ignore" || p.robot?.newsMode === "avoid"
                ? p.robot.newsMode
                : "avoid",
            log: Array.isArray(p.robot?.log) ? p.robot.log : [],
          },
        };
      },
    },
  ),
);

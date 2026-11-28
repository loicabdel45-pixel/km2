import { getSql } from "@/lib/db";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { RobotStrategyId } from "@/lib/robot/types";

export type PushBridge = {
  token: string;
  chatId: string;
  pair: PairId;
  timeframe: TimeframeId;
  enabled: boolean;
  strategy: RobotStrategyId;
};

function asStrategy(v: string | undefined | null): RobotStrategyId {
  if (v === "ict") return "ict";
  return "ict";
}

export async function readBridgeRaw(): Promise<PushBridge | null> {
  try {
    const sql = await getSql();
    const rows = await sql<{
      token: string;
      chat_id: string;
      pair: string;
      timeframe: string;
      enabled: boolean;
      strategy?: string;
    }>`select token, chat_id, pair, timeframe, enabled, strategy from push_bridge where id = 1`;
    const row = rows[0];
    if (!row) return null;
    return {
      token: row.token,
      chatId: row.chat_id,
      pair: row.pair as PairId,
      timeframe: row.timeframe as TimeframeId,
      enabled: Boolean(row.enabled),
      strategy: asStrategy(row.strategy),
    };
  } catch {
    return null;
  }
}

export async function readBridge(): Promise<PushBridge | null> {
  const row = await readBridgeRaw();
  if (!row?.enabled || !row.token || !row.chatId) return null;
  return row;
}

export async function writeBridge(b: PushBridge): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into push_bridge (id, token, chat_id, pair, timeframe, enabled, strategy, updated_at)
    values (1, ${b.token}, ${b.chatId}, ${b.pair}, ${b.timeframe}, ${b.enabled}, ${b.strategy}, now())
    on conflict (id) do update set
      token = excluded.token,
      chat_id = excluded.chat_id,
      pair = excluded.pair,
      timeframe = excluded.timeframe,
      enabled = excluded.enabled,
      strategy = excluded.strategy,
      updated_at = now()
  `;
}

export async function wasSent(fingerprint: string): Promise<boolean> {
  try {
    const sql = await getSql();
    const rows = await sql<{ fingerprint: string }>`
      select fingerprint from push_sent where fingerprint = ${fingerprint}
    `;
    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function markSent(fingerprint: string): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into push_sent (fingerprint, sent_at)
    values (${fingerprint}, now())
    on conflict (fingerprint) do nothing
  `;
}

export async function logPush(pair: string, headline: string, status: string, detail?: string): Promise<void> {
  try {
    const sql = await getSql();
    await sql`
      insert into push_log (pair, headline, status, detail)
      values (${pair}, ${headline}, ${status}, ${detail ?? null})
    `;
  } catch {
    /* ignore */
  }
}


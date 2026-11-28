import type { Setup } from "@/lib/smc/types";
import { formatPrice, getPair, type PairId } from "@/lib/market/pairs";
import { formatStamp } from "@/lib/smc/time";
import { killzoneLabel } from "@/lib/smc/ict";
import { buildMt5Ticket } from "@/lib/mt5/ticket";
import type { RobotReport, RobotStrategyId } from "@/lib/robot/types";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { NewsTake } from "@/lib/news/calendar";

export function setupAlertKey(pair: PairId, setup: Setup, timeframe?: TimeframeId): string {
  return `${pair}|${timeframe ?? "H1"}|${setup.time}|${setup.side}|${setup.grade}`;
}

export function escapeHtml(value: string): string {
  const amp = String.fromCharCode(38);
  return value
    .replace(/&/g, `${amp}amp;`)
    .replace(/</g, `${amp}lt;`)
    .replace(/>/g, `${amp}gt;`);
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function ticketBlock(
  pair: PairId,
  setup: Setup,
  timeframe: TimeframeId,
  kind?: "trade" | "prep",
  lastPrice?: number,
): string[] {
  const t = buildMt5Ticket(pair, setup, timeframe, lastPrice);
  const title =
    kind === "prep"
      ? `PREP · ${escapeHtml(t.side)} ${escapeHtml(t.symbol)}`
      : `POSITION LIVE · ${escapeHtml(t.side)} ${escapeHtml(t.symbol)}`;
  return [
    `<b>${title}</b>`,
    `<code>${escapeHtml(t.type)}</code> · RR ${escapeHtml(t.rr)} · lot ${escapeHtml(t.lot)}`,
    `<pre>${escapeHtml(t.block)}</pre>`,
    "<i>Copie le bloc → MT5 → Nouvel ordre → colle TYPE / VOLUME / PRIX / SL / TP.</i>",
  ];
}

export function formatTelegramAlert(
  pair: PairId,
  setup: Setup,
  sessionStart: number,
  sessionEnd: number,
  timeframe: TimeframeId = "H1",
): string {
  const extra = [
    `Session ${pad(sessionStart)}h–${pad(sessionEnd)}h GMT+1 · ${escapeHtml(timeframe)}`,
    `<code>${escapeHtml(formatStamp(setup.time))}</code>`,
    "",
    escapeHtml(setup.reasons.join(" · ") || "Sweep · CHOCH · FVG/OB · PD 50%"),
  ];
  return [...ticketBlock(pair, setup, timeframe), "", ...extra].join("\n");
}

export function formatRobotTelegram(
  report: RobotReport,
  _sessionStart: number,
  _sessionEnd: number,
  news?: NewsTake | null,
): string {
  const info = getPair(report.pair);
  const session = "ICT 24h/24 — copie ce ticket dans MT5";
  if (report.setup && (report.kind === "trade" || report.kind === "prep")) {
    const lines = [
      ...ticketBlock(
        report.pair,
        report.setup,
        report.timeframe,
        report.kind === "prep" ? "prep" : "trade",
        report.lastPrice,
      ),
      "",
      `${escapeHtml(info.label)} · ${escapeHtml(report.timeframe)} · ${escapeHtml(killzoneLabel(report.ict.killzone))}`,
      report.mtf?.board?.length
        ? `UT ${report.mtf.board.map((r) => `${escapeHtml(r.tf)} ${r.side === "buy" ? "BUY" : r.side === "sell" ? "SELL" : "—"}`).join(" · ")}`
        : report.mtf
          ? `AUTO UT ${escapeHtml(report.mtf.bias)} → ${escapeHtml(report.mtf.structure)} → ${escapeHtml(report.mtf.entry)}${report.mtf.refined ? " · raffiné" : ""}`
          : "ICT 24h/24 — copie ce ticket dans MT5",
      `<b>${escapeHtml(report.headline)}</b>`,
    ];
    for (const b of report.bullets.slice(0, 5)) lines.push(`• ${escapeHtml(b)}`);
    if (news) lines.push(escapeHtml(news.note));
    return lines.join("\n");
  }

  const tag = report.kind === "news" ? "NEWS" : "VEILLE";
  const lines = [
    `<b>ICT · ${escapeHtml(tag)}</b>`,
    `${escapeHtml(info.label)} · ${escapeHtml(report.timeframe)} · ${escapeHtml(killzoneLabel(report.ict.killzone))}`,
    session,
    "",
    `<b>${escapeHtml(report.headline)}</b>`,
    ...report.bullets.slice(0, 6).map((b) => `• ${escapeHtml(b)}`),
  ];
  if (news && !report.bullets.some((b) => b.includes(news.title))) {
    lines.push(`• ${escapeHtml(news.note)}`);
  }
  return lines.join("\n");
}

export function formatNewsTelegram(pair: PairId, timeframe: TimeframeId, news: NewsTake): string {
  const info = getPair(pair);
  return [
    `<b>Robot NEWS · ${escapeHtml(info.label)} · ${escapeHtml(timeframe)}</b>`,
    `<b>${escapeHtml(news.title)}</b> · ${escapeHtml(news.currency)} · ${escapeHtml(news.impact)}`,
    escapeHtml(news.note),
    news.blackout ? "<i>Pause d'entrée jusqu'au print. Pas de ticket MT5.</i>" : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatTestMessage(botName: string): string {
  return [
    "<b>Londres SMC · robot connecté</b>",
    botName ? `Bot ${escapeHtml(botName)} OK.` : "Bot OK.",
    "ICT 24h : D1, H4, H1, M15, M5 lus avant chaque ordre. Un HTF contre = pas de ticket.",
    "Copie le bloc et colle-le dans MT5 → Nouvel ordre.",
  ].join("\n");
}

export function strategyLabel(_id: RobotStrategyId): string {
  return "ICT 24h";
}

export { formatPrice };

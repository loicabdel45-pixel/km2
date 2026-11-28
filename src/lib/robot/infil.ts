import { runSmc } from "@/lib/smc/engine";
import { killzoneAt, killzoneLabel, type IctState } from "@/lib/smc/ict";
import { isInSession } from "@/lib/smc/time";
import type { BarSnapshot, Candle, Setup, SmcConfig, SmcResult } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";
import type { TimeframeId } from "@/lib/market/timeframes";
import type { NewsTake } from "@/lib/news/calendar";
import type { NewsMode, RobotKind, RobotReport, Vote, VoteBoard } from "./types";

const MIN_RR = 1.8;
const SETUP_MAX_AGE = 2;

function idleIct(time: number, bias: IctState["bias"] = "range"): IctState {
  return {
    killzone: killzoneAt(time),
    bias,
    discount: false,
    premium: false,
    mid: null,
    rangeHigh: null,
    rangeLow: null,
    orderBlock: null,
    sweep: null,
    fvg: null,
    equalHighs: false,
    equalLows: false,
    mss: null,
  };
}

function ictFromBar(current: BarSnapshot | null, lastTime: number): IctState {
  if (!current) return idleIct(lastTime);
  return {
    killzone: killzoneAt(current.time),
    bias: current.structure,
    discount: current.discount,
    premium: current.premium,
    mid: current.z50,
    rangeHigh: current.swingHigh,
    rangeLow: current.swingLow,
    orderBlock: current.orderBlock
      ? {
          type: current.orderBlock.type,
          time: current.orderBlock.time,
          top: current.orderBlock.top,
          bottom: current.orderBlock.bottom,
        }
      : null,
    sweep: current.sweepSsl
      ? { type: "buy-liq", time: current.time, price: current.swingLow ?? 0 }
      : current.sweepBsl
        ? { type: "sell-liq", time: current.time, price: current.swingHigh ?? 0 }
        : null,
    fvg: current.fvg,
    equalHighs: current.equalHighs,
    equalLows: current.equalLows,
    mss: current.chochBull ? "bull" : current.chochBear ? "bear" : null,
  };
}

function stillLive(setup: Setup, last: Candle, barIndex: number): boolean {
  if (barIndex - setup.barIndex < 0 || barIndex - setup.barIndex > SETUP_MAX_AGE) return false;
  if (setup.side === "buy") {
    if (last.low <= setup.sl) return false;
    if (last.high >= setup.tp) return false;
    return true;
  }
  if (last.high >= setup.sl) return false;
  if (last.low <= setup.tp) return false;
  return true;
}

function pickLiveSetup(smc: SmcResult, last: Candle): Setup | null {
  const i = Math.max(0, smc.bars.length - 1);
  if (smc.current?.setup && stillLive(smc.current.setup, last, i)) return smc.current.setup;
  const pool = [...smc.setups, ...smc.watches].sort((a, b) => b.barIndex - a.barIndex);
  for (const s of pool) {
    if (stillLive(s, last, i)) return s;
  }
  return null;
}

function rrOf(setup: Setup): number {
  const risk = Math.abs(setup.entry - setup.sl);
  if (risk <= 0) return 0;
  return Math.abs(setup.tp - setup.entry) / risk;
}

/**
 * ICT only, 24h. Sweep → CHOCH → retour FVG/OB en discount/premium.
 * A+++ = ordre live. A++ = prep (CHOCH sans POI encore). News high-impact = pause.
 */
export function runIct(
  candles: Candle[],
  config: SmcConfig,
  pair: PairId,
  timeframe: TimeframeId,
  news: NewsTake | null,
  opts?: { newsMode?: NewsMode },
): RobotReport {
  const last = candles[candles.length - 1];
  const newsMode = opts?.newsMode ?? "avoid";
  const inSession = last ? isInSession(last.time, config.sessionStart, config.sessionEnd) : false;
  const now = Math.floor(Date.now() / 1000);

  const blank: VoteBoard = {
    sweep: false,
    choch: false,
    poi: false,
    pd: false,
    side: "flat",
    rejected: last ? [] : ["Pas de bougies"],
  };

  if (!last) {
    return {
      id: `${Date.now()}-empty`,
      at: Date.now(),
      pair,
      timeframe,
      strategy: "ict",
      kind: "idle",
      inSession: false,
      headline: "Pas de bougies",
      bullets: ["En attente du flux Twelve Data."],
      fingerprint: "ict|empty",
      setup: null,
      ict: idleIct(now),
      news,
      sent: false,
      votes: blank,
    };
  }

  const smc = runSmc(candles, config);
  const bar = smc.current;
  const setup = pickLiveSetup(smc, last);
  const ict = ictFromBar(bar, last.time);
  const c = bar?.confluence;

  const sweep = Boolean(c?.sweep || bar?.equalHighs || bar?.equalLows);
  const choch = Boolean(c?.choch || ict.mss);
  const poi = Boolean(c?.poi || bar?.inFvg || bar?.inOb);
  const pd = Boolean(c?.pdOk || (setup?.side === "buy" && bar?.discount) || (setup?.side === "sell" && bar?.premium));
  const side: Vote = setup?.side ?? (ict.mss === "bull" ? "buy" : ict.mss === "bear" ? "sell" : "flat");

  const rejected: string[] = [];
  const newsBlock = newsMode !== "ignore" && Boolean(news?.blackout && news.impact === "high");
  if (newsBlock && news) rejected.push(`Pause news — ${news.title} dans ${Math.max(0, news.minutesTo)} min`);
  if (!sweep) rejected.push("Pas de sweep / liquidité prise");
  if (!choch) rejected.push("Pas de CHOCH");
  if (!poi) rejected.push("Prix hors FVG / order block");
  if (setup && !pd) rejected.push(setup.side === "buy" ? "Long hors discount" : "Short hors premium");
  const rr = setup ? rrOf(setup) : 0;
  if (setup && rr > 0 && rr < MIN_RR) rejected.push(`RR ${rr.toFixed(1)} < ${MIN_RR}`);

  let kind: RobotKind = "idle";
  if (newsBlock) kind = "news";
  else if (setup?.grade === "A+++" && rr >= MIN_RR && pd) kind = "trade";
  else if (setup && rr >= 1.5 && choch) kind = "prep";
  else if (choch && sweep) kind = "prep";

  const votes: VoteBoard = {
    sweep,
    choch,
    poi,
    pd,
    side,
    rejected: kind === "trade" ? [] : rejected.slice(0, 4),
    smc: side,
    score: [sweep, choch, poi, pd].filter(Boolean).length,
    need: 4,
  };

  const bullets: string[] = [
    `ICT ${[sweep, choch, poi, pd].filter(Boolean).length}/4 · ${timeframe} · 24h ON`,
    `Killzone ${killzoneLabel(ict.killzone)} — contexte, pas un filtre`,
  ];
  if (bar?.structure === "bull") bullets.push("Structure HH-HL — BOS haussier");
  else if (bar?.structure === "bear") bullets.push("Structure LH-LL — BOS baissier");
  else bullets.push("Structure range — on attend un CHOCH");
  if (bar?.discount) bullets.push("Prix en discount (sous EQ 50%) — longs seulement");
  if (bar?.premium) bullets.push("Prix en premium (au-dessus EQ 50%) — shorts seulement");
  if (bar?.sweepSsl) bullets.push("Sweep SSL — liquidité des vendeurs prise");
  if (bar?.sweepBsl) bullets.push("Sweep BSL — liquidité des acheteurs prise");
  if (bar?.chochBull) bullets.push("CHOCH haussier confirmé");
  if (bar?.chochBear) bullets.push("CHOCH baissier confirmé");
  if (bar?.fvg) bullets.push(`FVG ${bar.fvg.type === "bull" ? "haussier" : "baissier"}`);
  if (bar?.orderBlock) bullets.push(`Order block ${bar.orderBlock.type === "bull" ? "haussier" : "baissier"}`);
  if (news) bullets.push(news.note);
  if (kind === "trade" && setup) bullets.push(`ORDRE ${setup.side.toUpperCase()} ${setup.grade} · RR ${rr.toFixed(1)}`);
  else if (votes.rejected[0]) bullets.push(`Filtre : ${votes.rejected[0]}`);

  const headline =
    kind === "trade" && setup
      ? `${setup.side === "buy" ? "BUY" : "SELL"} ${setup.grade} · ICT · ${timeframe}`
      : kind === "news" && news
        ? `PAUSE · ${news.title}`
        : kind === "prep" && setup
          ? `PREP ${setup.side === "buy" ? "LONG" : "SHORT"} ${setup.grade} · ${timeframe}`
          : kind === "prep"
            ? `PREP ICT · ${timeframe}`
            : `Veille ICT 24h · ${timeframe}`;

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    pair,
    timeframe,
    strategy: "ict",
    kind,
    inSession,
    headline,
    bullets: bullets.slice(0, 9),
    fingerprint: ["ict", kind, setup?.side ?? "x", String(setup?.time ?? 0), timeframe].join("|"),
    setup: kind === "trade" || kind === "prep" ? setup : setup,
    ict,
    news,
    sent: false,
    lastPrice: last.close,
    votes,
    reason: kind === "trade" ? "ICT_A3" : votes.rejected[0] ?? kind,
  };
}

export const runInfil = runIct;

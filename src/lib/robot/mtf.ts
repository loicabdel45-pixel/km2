import type { Candle, Setup, SmcConfig } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";
import {
  TIMEFRAMES,
  canResampleTo,
  MTF_HTF,
  MTF_LTF,
  type TimeframeId,
} from "@/lib/market/timeframes";
import { resampleCandles } from "@/lib/market/ohlc";
import type { NewsTake } from "@/lib/news/calendar";
import { runIct } from "./infil";
import { analyzeTriple } from "./triple";
import { runSmc } from "@/lib/smc/engine";
import type { MtfBoardRow, NewsMode, RobotKind, RobotReport, Vote } from "./types";

export type CandlePacks = Partial<Record<TimeframeId, Candle[]>>;

/** Remplit les UT manquantes par resampling (M15 → M30/H1, etc.). */
export function fillPacks(packs: CandlePacks): CandlePacks {
  const filled: CandlePacks = { ...packs };
  const have = TIMEFRAMES.filter((t) => (packs[t.id]?.length ?? 0) >= 40);
  for (const target of TIMEFRAMES) {
    if ((filled[target.id]?.length ?? 0) >= 30) continue;
    const src = have
      .filter((s) => canResampleTo(s.seconds, target.seconds))
      .sort((a, b) => a.seconds - b.seconds)[0];
    if (!src) continue;
    const resampled = resampleCandles(packs[src.id]!, target.seconds);
    if (resampled.length >= 20) filled[target.id] = resampled;
  }
  return filled;
}

function label(v: Vote | undefined): string {
  if (v === "buy") return "BUY";
  if (v === "sell") return "SELL";
  return "—";
}

function htfBiasOf(report: RobotReport): Vote {
  if (report.ict.bias === "bull") return "buy";
  if (report.ict.bias === "bear") return "sell";
  return "flat";
}

function ltfVoteOf(report: RobotReport): Vote {
  if (report.setup?.side) return report.setup.side;
  if (report.votes?.side && report.votes.side !== "flat") return report.votes.side;
  return htfBiasOf(report);
}

type TfRead = {
  tf: TimeframeId;
  side: Vote;
  report: RobotReport;
};

/**
 * Lit D1, H4, H1, M15, M5 (et M30 si resample).
 * Une position ne part que si aucune UT supérieure ne vote contre.
 */
export function runMtf(
  packs: CandlePacks,
  config: SmcConfig,
  pair: PairId,
  chartTf: TimeframeId,
  news: NewsTake | null,
  opts?: { newsMode?: NewsMode },
): RobotReport {
  const filled = fillPacks(packs);
  const newsMode = opts?.newsMode ?? "avoid";
  const order: TimeframeId[] = ["D1", "H4", "H1", "M30", "M15", "M5", "M1"];
  const seen = new Set<TimeframeId>();
  const reads: TfRead[] = [];

  for (const tf of order) {
    if (seen.has(tf)) continue;
    seen.add(tf);
    const candles = filled[tf];
    if (!candles || candles.length < 20) continue;
    const report = runIct(candles, config, pair, tf, news, { newsMode });
    const htf = (MTF_HTF as string[]).includes(tf);
    reads.push({
      tf,
      side: htf ? htfBiasOf(report) : ltfVoteOf(report),
      report,
    });
  }

  if (!reads.length) {
    const empty = runIct([], config, pair, chartTf, news, { newsMode });
    return {
      ...empty,
      headline: "Pas de bougies multi-UT",
      bullets: ["En attente D1 / H4 / H1 / M15."],
      mtf: {
        bias: "H4",
        structure: "H1",
        entry: "M15",
        biasSide: "flat",
        structureSide: "flat",
        entrySide: "flat",
        refined: false,
        board: [],
        agree: 0,
        need: 3,
        aligned: false,
        veto: "Pas de bougies",
      },
    };
  }

  const byTf = (id: TimeframeId) => reads.find((r) => r.tf === id);
  const d1 = byTf("D1");
  const h4 = byTf("H4");
  const h1 = byTf("H1");
  const m15 = byTf("M15");
  const m5 = byTf("M5");
  const m30 = byTf("M30");

  const htfReads = reads.filter((r) => (MTF_HTF as string[]).includes(r.tf));
  const htfSides = htfReads.map((r) => r.side).filter((s) => s !== "flat");
  const htfConflict = htfSides.includes("buy") && htfSides.includes("sell");
  const htfBias: Vote =
    (d1 && d1.side !== "flat" ? d1.side : null) ??
    (h4 && h4.side !== "flat" ? h4.side : null) ??
    (h1 && h1.side !== "flat" ? h1.side : null) ??
    "flat";

  const against = reads.filter((r) => r.side !== "flat" && htfBias !== "flat" && r.side !== htfBias);
  const againstHtf = against.filter((r) => (MTF_HTF as string[]).includes(r.tf));
  const againstLtf = against.filter((r) => (MTF_LTF as string[]).includes(r.tf));
  const agree = reads.filter((r) => r.side === htfBias && htfBias !== "flat");
  const agreeHtf = agree.filter((r) => (MTF_HTF as string[]).includes(r.tf)).length;
  const agreeLtf = agree.filter((r) => (MTF_LTF as string[]).includes(r.tf)).length;

  const entryPick = [m5, m15, m30, h1].find((r) => r?.report.setup && r.report.setup.side === htfBias) ?? null;
  const source =
    entryPick?.report ?? m15?.report ?? h1?.report ?? h4?.report ?? reads[0]?.report ?? runIct([], config, pair, chartTf, news, { newsMode });
  let setup: Setup | null =
    entryPick?.report.setup && entryPick.report.setup.side === htfBias ? entryPick.report.setup : null;

  const veto: string[] = [];
  if (source.kind === "news") {
    /* news handled below */
  } else if (htfBias === "flat") {
    veto.push("Pas de biais D1/H4/H1 — on n'entre pas");
  } else if (htfConflict) {
    const a = htfReads.filter((r) => r.side === "buy").map((r) => r.tf).join("/");
    const b = htfReads.filter((r) => r.side === "sell").map((r) => r.tf).join("/");
    veto.push(`HTF en conflit : ${a} BUY vs ${b} SELL`);
  } else if (againstHtf.length) {
    veto.push(`${againstHtf.map((r) => r.tf).join("/")} vote contre ${htfBias.toUpperCase()}`);
  } else if (againstLtf.length) {
    veto.push(`${againstLtf.map((r) => r.tf).join("/")} pas aligné — on attend`);
  } else if (agreeHtf < 1) {
    veto.push("Aucun HTF d'accord");
  } else if (agreeLtf < 1) {
    veto.push("Aucun LTF d'accord — pas d'entrée raffinée");
  } else if (!setup) {
    veto.push("Pas de setup ICT dans le sens du biais");
  }

  const newsHit = reads.find((r) => r.report.kind === "news");
  const execTf: TimeframeId = (filled[chartTf]?.length ?? 0) >= 50 ? chartTf : "H1";
  const execCandles = filled[execTf] ?? filled.H1 ?? [];
  const triple = execCandles.length >= 40 ? analyzeTriple(execCandles, runSmc(execCandles, config)) : null;
  const liveSetup = triple?.setups.filter((s) => execCandles.length - 1 - s.barIndex <= 2).at(-1) ?? null;

  let kind: RobotKind = "idle";
  if (newsHit) kind = "news";
  else if (liveSetup) {
    kind = "trade";
    setup = liveSetup;
  } else if (triple && triple.sr !== "flat" && (triple.sr === triple.smc || triple.sr === triple.ict)) {
    kind = "prep";
  }

  if (kind !== "trade") setup = null;

  const entryTf = execTf;
  const biasTf = d1?.side && d1.side !== "flat" ? "D1" : h4 ? "H4" : "H1";
  const aligned = kind === "trade" && setup != null;
  const refined = aligned;
  const sideNow = setup?.side ?? triple?.side ?? "flat";

  const board: MtfBoardRow[] = [
    { tf: "H1", side: triple?.sr ?? "flat" },
    { tf: "H4", side: triple?.smc ?? "flat" },
    { tf: "D1", side: triple?.ict ?? "flat" },
  ];
  const line = `S/R ${label(triple?.sr)}  SMC ${label(triple?.smc)}  ICT ${label(triple?.ict)}`;

  const bullets = [
    triple?.srNote ?? "Support / résistance",
    triple?.smcNote ?? "SMC",
    triple?.ictNote ?? "ICT",
    line,
  ];
  if (kind === "trade" && setup) bullets.push(`ORDRE ${setup.side.toUpperCase()} — les trois sont d'accord`);
  else if (kind !== "news") bullets.push("Il manque l'accord des trois. Pas d'ordre.");

  const headline =
    kind === "trade" && setup
      ? `${setup.side === "buy" ? "BUY" : "SELL"} ${setup.grade} · S/R + SMC + ICT`
      : kind === "news"
        ? (newsHit?.report.headline ?? source.headline)
        : kind === "prep"
          ? `PREP ${sideNow === "buy" ? "LONG" : sideNow === "sell" ? "SHORT" : ""} · ${execTf}`
          : "Veille — S/R, SMC et ICT ne sont pas d'accord";

  const votes = {
    ...(source.votes ?? { sweep: false, choch: false, poi: false, pd: false, side: sideNow, rejected: [] }),
    side: sideNow === "flat" ? htfBias : sideNow,
    sr: triple?.sr ?? "flat",
    smc: triple?.smc ?? "flat",
    score: [triple?.sr, triple?.smc, triple?.ict].filter((v) => v && v !== "flat" && v === (triple?.sr ?? "flat")).length,
    need: 3,
    srNote: triple?.srNote ?? null,
    rejected:
      kind === "trade"
        ? []
        : [triple?.sr === "flat" ? "S/R neutre" : "", triple?.smc !== triple?.sr ? "SMC pas d'accord" : "", triple?.ict !== triple?.sr ? "ICT pas d'accord" : ""].filter(Boolean),
  };

  const entryPx = filled[entryTf] ?? [];

  return {
    ...source,
    timeframe: setup ? entryTf : chartTf,
    kind,
    headline,
    bullets: bullets.slice(0, 9),
    fingerprint: ["triple", kind, execTf, setup?.side ?? "x", String(setup?.time ?? 0)].join("|"),
    setup: kind === "trade" ? setup : null,
    lastPrice: entryPx[entryPx.length - 1]?.close,
    votes,
    pd: null,
    mtf: {
      bias: biasTf,
      structure: "H1",
      entry: entryTf,
      biasSide: triple?.ict ?? "flat",
      structureSide: triple?.smc ?? "flat",
      entrySide: triple?.sr ?? "flat",
      refined,
      board,
      agree: [triple?.sr, triple?.smc, triple?.ict].filter((v) => v && v !== "flat" && v === triple?.sr).length,
      need: 3,
      aligned,
      veto: kind === "trade" ? null : headline,
    },
    reason: kind === "trade" ? "SR_SMC_ICT" : headline,
  };
}



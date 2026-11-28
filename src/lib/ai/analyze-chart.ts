import { createServerFn } from "@tanstack/react-start";

export type ChartAnalysis = {
  pair: string | null;
  timeframe: string | null;
  h4Bias: "bull" | "bear" | "range" | "unknown";
  inSessionLikely: boolean | null;
  inDiscountZone: boolean | null;
  fvg: "bull" | "bear" | "none" | "unknown";
  bos: "bull" | "bear" | "none" | "unknown";
  engulfing: "bull" | "bear" | "none" | "unknown";
  setup: "A+++_BUY" | "A+++_SELL" | "WATCH" | "NONE";
  entry: number | null;
  sl: number | null;
  tp: number | null;
  commentary: string;
  checklist: { label: string; ok: boolean; note: string }[];
};

const SYSTEM = `Tu es un lecteur SMC (Smart Money Concepts) pour un trader qui n'opère QUE la session de Londres filtrée 10h–12h heure de Douala (GMT+1).

Règles V6 "SMC Fib + FVG + Engulfing + Filtre Heure":
1. Biais H4 : haussier si HH+HL, baissier si LH+LL.
2. Zone Fib sur le vrai swing H1 : golden pocket 0.50–0.618.
3. FVG (fair value gap 3 bougies) doit chevaucher la zone.
4. BOS : close au-delà du plus haut/bas des 5 bougies précédentes.
5. Engulfing V6 : deux bougies dans le sens du biais, la seconde englobe le corps de la précédente.
6. TOUT doit se passer dans 10h–12h GMT+1. Hors session = pas de trade. Règle d'or : pas de fond bleu = pas de trade.
7. BUY A+++ : session + zone + FVG dans zone + BOS haussier + engulfing haussier + H4 haussier. SL = 0.786, TP = 1.272.
8. SELL A+++ : miroir baissier.

Réponds UNIQUEMENT en JSON valide (pas de markdown) avec ce schéma:
{
  "pair": string|null,
  "timeframe": string|null,
  "h4Bias": "bull"|"bear"|"range"|"unknown",
  "inSessionLikely": boolean|null,
  "inDiscountZone": boolean|null,
  "fvg": "bull"|"bear"|"none"|"unknown",
  "bos": "bull"|"bear"|"none"|"unknown",
  "engulfing": "bull"|"bear"|"none"|"unknown",
  "setup": "A+++_BUY"|"A+++_SELL"|"WATCH"|"NONE",
  "entry": number|null,
  "sl": number|null,
  "tp": number|null,
  "commentary": string,
  "checklist": [{"label": string, "ok": boolean, "note": string}]
}
checklist: Session, Biais H4, Zone 0.50-0.618, FVG dans zone, BOS, Engulfing.
commentary: 4-8 phrases, français, direct, sans emoji. Si le graphe ne montre pas l'heure, dis-le et refuse l'A+++.`;

function extractJson(text: string): string {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text;
}

export const analyzeChartImage = createServerFn({ method: "POST" })
  .validator((input: { image: string; mime: string; note?: string }) => input)
  .handler(async ({ data }): Promise<{ ok: true; analysis: ChartAnalysis } | { ok: false; error: string }> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: "Analyse IA indisponible pour le moment." };
    if (!data.image || data.image.length > 1_200_000) {
      return { ok: false, error: "Image trop lourde. Compresse le screenshot." };
    }
    const mime = data.mime === "image/jpeg" ? "image/jpeg" : "image/png";
    const userText = [
      "Analyse ce graphique selon la stratégie SMC V6 Londres 10h–12h GMT+1.",
      data.note ? `Note du trader: ${data.note.slice(0, 400)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 900,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              {
                type: "image_url",
                image_url: { url: `data:${mime};base64,${data.image}` },
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `Lecture du graphe impossible (${res.status}).` };
    }
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = body.choices?.[0]?.message?.content ?? "";
    try {
      const parsed = JSON.parse(extractJson(text)) as ChartAnalysis;
      if (!parsed.commentary) parsed.commentary = "Lecture incomplète.";
      if (!Array.isArray(parsed.checklist)) parsed.checklist = [];
      return { ok: true, analysis: parsed };
    } catch {
      return {
        ok: false,
        error: "Réponse IA illisible. Réessaie avec un screenshot plus net.",
      };
    }
  });

import { createServerFn } from "@tanstack/react-start";

export type InstBriefInput = {
  pair: string;
  timeframe: string;
  side: "buy" | "sell";
  zone: string | null;
  entry: string | null;
  theirExit: string | null;
  yourExit: string | null;
  pool: string | null;
  entryOpen: boolean;
  status: string;
};

const SYSTEM = `Tu es un lecteur ICT. Tu parles uniquement des zones où les grandes institutions entrent et sortent.
On te donne des prix déjà calculés. Tu n'as pas le droit d'en inventer d'autres, ni de les arrondir autrement.
Ta tâche : dire en 3 phrases de français, sans emoji,
1) où elles entrent,
2) le prix exact où elles sortent (leur liquidité),
3) le prix exact où le trader doit sortir AVANT elles.
Si l'entrée est fermée ou le CHOCH est vieux, dis de ne pas entrer, et donne seulement la sortie si elle existe.
Si le statut est trop-tard, dis de ne rien faire.`;

export const narrateInstitutions = createServerFn({ method: "POST" })
  .validator((input: InstBriefInput) => input)
  .handler(async ({ data }): Promise<{ ok: true; text: string } | { ok: false; error: string }> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: "Lecture chiffrée locale." };
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 280,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: `Paire ${data.pair} ${data.timeframe}. Côté ${data.side}. Statut ${data.status}. Entrée ouverte: ${data.entryOpen ? "oui" : "non"}. Zone: ${data.zone ?? "aucune"}. Entrée: ${data.entry ?? "—"}. Elles sortent: ${data.theirExit ?? "—"} (${data.pool ?? "liquidité"}). Tu sors avant: ${data.yourExit ?? "—"}.`,
          },
        ],
      }),
    });
    if (!res.ok) return { ok: false, error: "Lecture IA indisponible." };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return { ok: false, error: "Réponse vide." };
    return { ok: true, text };
  });

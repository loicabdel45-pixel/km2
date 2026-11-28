import { createServerFn } from "@tanstack/react-start";

type TgResponse<T> = {
  ok: boolean;
  description?: string;
  result?: T;
};

type TgUser = {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
};

type TgChat = {
  id: number;
  type: string;
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
};

type TgMessage = {
  message_id: number;
  chat: TgChat;
  text?: string;
  date?: number;
};

type TgUpdate = {
  update_id: number;
  message?: TgMessage;
  channel_post?: TgMessage;
  my_chat_member?: { chat: TgChat };
};

export type TelegramChatHint = {
  id: string;
  title: string;
  type: string;
};

function tokenError(token: string): string | null {
  const t = token.trim();
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(t)) {
    return "Token BotFather invalide. Il ressemble à 123456:AAH…";
  }
  return null;
}

function mapTgError(description: string, status: number): string {
  const x = description.toLowerCase();
  if (x.includes("unauthorized") || status === 401) {
    return "Token refusé par Telegram. Recrée le bot dans @BotFather.";
  }
  if (x.includes("chat not found")) {
    return "Chat introuvable. Écris d'abord un message à ton bot, puis détecte le chat.";
  }
  if (x.includes("bot was blocked") || x.includes("blocked by the user")) {
    return "Le bot est bloqué. Débloque-le dans Telegram.";
  }
  if (x.includes("forbidden") || status === 403) {
    return "Le bot n'a pas le droit d'écrire dans ce chat.";
  }
  if (x.includes("too many requests")) {
    return "Telegram limite le débit. Réessaie dans une minute.";
  }
  return description || `Telegram a répondu ${status}.`;
}

async function telegram<T>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  const url = `https://api.telegram.org/bot${token}/${method}`;
  try {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body
        ? { "Content-Type": "application/json", Accept: "application/json" }
        : { Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as TgResponse<T>;
    if (!json.ok || json.result === undefined) {
      return { ok: false, error: mapTgError(json.description ?? "", res.status) };
    }
    return { ok: true, result: json.result };
  } catch {
    return { ok: false, error: "Impossible de joindre Telegram depuis le serveur." };
  }
}

function chatTitle(chat: TgChat): string {
  if (chat.title) return chat.title;
  const name = [chat.first_name, chat.last_name].filter(Boolean).join(" ");
  if (name) return name;
  if (chat.username) return `@${chat.username}`;
  return `Chat ${chat.id}`;
}

export async function resolveTelegramTarget(
  token: string,
  chatId?: string,
): Promise<
  | { ok: true; username: string; chatId: string; chatTitle: string }
  | { ok: false; error: string }
> {
  const bad = tokenError(token);
  if (bad) return { ok: false, error: bad };
  const me = await telegram<TgUser>(token.trim(), "getMe");
  if (!me.ok) return { ok: false, error: me.error };
  const username = me.result.username ? `@${me.result.username}` : me.result.first_name;
  const given = (chatId ?? "").trim();
  if (given) return { ok: true, username, chatId: given, chatTitle: given };

  const updates = await telegram<TgUpdate[]>(token.trim(), "getUpdates", {
    limit: 50,
    timeout: 0,
  });
  if (!updates.ok) return { ok: false, error: updates.error };
  const seen = new Map<string, TelegramChatHint>();
  for (const update of updates.result) {
    const chat = update.message?.chat ?? update.channel_post?.chat ?? update.my_chat_member?.chat;
    if (!chat) continue;
    const id = String(chat.id);
    seen.set(id, { id, title: chatTitle(chat), type: chat.type });
  }
  const chats = [...seen.values()];
  const last = chats[chats.length - 1];
  if (!last) {
    return {
      ok: false,
      error:
        "Aucun message reçu. Ouvre ton bot dans Telegram, envoie un texte (ex. hello), puis recolle le token.",
    };
  }
  return { ok: true, username, chatId: last.id, chatTitle: last.title };
}

export async function deliverTelegram(
  token: string,
  chatId: string,
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const bad = tokenError(token);
  if (bad) return { ok: false, error: bad };
  const id = chatId.trim();
  if (!id) return { ok: false, error: "Indique un chat ID." };
  const body = text.trim();
  if (!body) return { ok: false, error: "Message vide." };
  if (body.length > 3900) return { ok: false, error: "Message trop long pour Telegram." };
  const res = await telegram<{ message_id: number }>(token.trim(), "sendMessage", {
    chat_id: id,
    text: body,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true };
}

export const verifyTelegramBot = createServerFn({ method: "POST" })
  .validator((input: { token: string }) => input)
  .handler(async ({ data }) => {
    const bad = tokenError(data.token);
    if (bad) return { ok: false as const, error: bad };
    const res = await telegram<TgUser>(data.token.trim(), "getMe");
    if (!res.ok) return { ok: false as const, error: res.error };
    const username = res.result.username ? `@${res.result.username}` : res.result.first_name;
    return { ok: true as const, username };
  });

export const detectTelegramChat = createServerFn({ method: "POST" })
  .validator((input: { token: string }) => input)
  .handler(async ({ data }) => {
    const bad = tokenError(data.token);
    if (bad) return { ok: false as const, error: bad };
    const res = await telegram<TgUpdate[]>(data.token.trim(), "getUpdates", {
      limit: 50,
      timeout: 0,
    });
    if (!res.ok) return { ok: false as const, error: res.error };

    const seen = new Map<string, TelegramChatHint>();
    for (const update of res.result) {
      const chat =
        update.message?.chat ?? update.channel_post?.chat ?? update.my_chat_member?.chat;
      if (!chat) continue;
      const id = String(chat.id);
      seen.set(id, { id, title: chatTitle(chat), type: chat.type });
    }
    const chats = [...seen.values()].reverse();
    if (chats.length === 0) {
      return {
        ok: false as const,
        error:
          "Aucun message reçu. Ouvre ton bot dans Telegram, envoie n'importe quel texte, puis réessaie.",
      };
    }
    return { ok: true as const, chats };
  });

export const sendTelegramMessage = createServerFn({ method: "POST" })
  .validator((input: { token: string; chatId: string; text: string }) => input)
  .handler(async ({ data }) => deliverTelegram(data.token, data.chatId, data.text));

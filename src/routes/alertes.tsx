import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Bell, Eye, EyeOff, Send, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { detectTelegramChat, verifyTelegramBot, type TelegramChatHint } from "@/lib/telegram/api";
import { dispatchTelegramSetup, dispatchTelegramTest } from "@/lib/telegram/dispatch";
import { lockTelegram, pushLockStatus, unlockTelegram } from "@/lib/push/client";
import { useAppStore, type TelegramGradeFilter } from "@/lib/store";
import { formatStamp } from "@/lib/smc/time";
import { formatPrice, getPair } from "@/lib/market/pairs";
import { cn } from "@/lib/utils";
import { CopyMt5Button } from "@/components/mt5-ticket";
import { levelsToSetup } from "@/lib/mt5/ticket";

export const Route = createFileRoute("/alertes")({ component: AlertesPage });

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] uppercase tracking-[0.14em] text-faint">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}

function AlertesPage() {
  const telegram = useAppStore((s) => s.telegram);
  const patchTelegram = useAppStore((s) => s.patchTelegram);
  const clearAlertLog = useAppStore((s) => s.clearAlertLog);
  const pair = useAppStore((s) => s.pair);
  const timeframe = useAppStore((s) => s.timeframe);
  const config = useAppStore((s) => s.config);
  const journal = useAppStore((s) => s.journal);

  const [showToken, setShowToken] = useState(true);
  const [busy, setBusy] = useState<"verify" | "detect" | "test" | "last" | "lock" | null>(null);
  const [chats, setChats] = useState<TelegramChatHint[]>([]);
  const [serverLocked, setServerLocked] = useState(false);
  const [serverTail, setServerTail] = useState("");

  const armed =
    telegram.enabled && telegram.token.trim().length > 0 && telegram.chatId.trim().length > 0;

  useEffect(() => {
    let cancelled = false;
    void pushLockStatus({ data: {} })
      .then((status) => {
        if (cancelled || !status.ok) return;
        setServerLocked(status.locked);
        setServerTail(status.chatTail);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [telegram.enabled, telegram.chatId]);

  const lock = async (token = telegram.token, chatId = telegram.chatId) => {
    const clean = token.trim();
    if (!clean) {
      toast.error("Colle d'abord le token BotFather.");
      return;
    }
    setBusy("lock");
    try {
      const res = await lockTelegram({
        data: { token: clean, chatId: chatId.trim(), pair, timeframe },
      });
      if (!res.ok) {
        toast.error(res.error);
        patchTelegram({ lastError: res.error });
        return;
      }
      patchTelegram({
        token: clean,
        chatId: res.chatId,
        botName: res.username,
        enabled: true,
        lastError: null,
      });
      useAppStore.getState().patchRobot({ enabled: true, autoSend: true, offSession: true });
      setServerLocked(true);
      setServerTail(res.chatId.slice(-4));
      toast.success(
        res.confirmed
          ? "Verrouillé. Un message est parti sur Telegram — les signaux continuent même si tu fermes l'app."
          : `Verrouillé. Confirmation Telegram : ${res.confirmError ?? "non envoyée"}.`,
      );
    } finally {
      setBusy(null);
    }
  };

  const unlock = async () => {
    setBusy("lock");
    try {
      const res = await unlockTelegram({
        data: { token: telegram.token, chatId: telegram.chatId },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      patchTelegram({ enabled: false, lastError: null });
      setServerLocked(false);
      toast.success("Verrou coupé. Plus aucun signal tant que tu ne reverrouilles pas.");
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    setBusy("verify");
    try {
      const res = await verifyTelegramBot({ data: { token: telegram.token } });
      if (!res.ok) {
        toast.error(res.error);
        patchTelegram({ botName: "", lastError: res.error });
        return;
      }
      patchTelegram({ botName: res.username, lastError: null });
      toast.success(`Bot ${res.username} reconnu.`);
    } finally {
      setBusy(null);
    }
  };

  const detect = async () => {
    setBusy("detect");
    try {
      const res = await detectTelegramChat({ data: { token: telegram.token } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setChats(res.chats);
      if (res.chats.length === 1) {
        const chat = res.chats[0]!;
        patchTelegram({ chatId: chat.id });
        toast.success(`Chat ${chat.title} détecté.`);
      } else {
        toast.success(`${res.chats.length} chats trouvés — choisis le tien.`);
      }
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    try {
      const res = await dispatchTelegramTest({
        token: telegram.token,
        chatId: telegram.chatId,
        botName: telegram.botName,
      });
      if (res.ok) toast.success("Message test envoyé. Vérifie Telegram.");
      else toast.error(res.error);
    } finally {
      setBusy(null);
    }
  };

  const sendLast = async () => {
    const last = journal[0];
    if (!last) {
      toast.error("Aucun setup dans le journal. Journalise un A+++ depuis le terminal.");
      return;
    }
    setBusy("last");
    try {
      const res = await dispatchTelegramSetup({
        pair: last.pair,
        setup: {
          time: last.time,
          barIndex: 0,
          side: last.side,
          grade: last.grade,
          entry: last.entry,
          sl: last.sl,
          tp: last.tp,
          z50: last.entry,
          z618: last.entry,
          z786: last.sl,
          z1272: last.tp,
          swingHigh: last.tp,
          swingLow: last.sl,
          reasons: last.note ? last.note.split(" · ") : ["Journal"],
          missing: [],
        },
        token: telegram.token,
        chatId: telegram.chatId,
        sessionStart: config.sessionStart,
        sessionEnd: config.sessionEnd,
      });
      if (res.ok) toast.success("Dernier setup du journal envoyé.");
      else toast.error(res.error);
    } finally {
      setBusy(null);
    }
  };

  const setGrades = (grades: TelegramGradeFilter) => patchTelegram({ grades });

  return (
    <main className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">Push</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">
            Alertes Telegram
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Colle le token BotFather. Une fois verrouillé, le robot envoie les
            tickets ICT sur Telegram même si tu n'es pas connecté à l'application.
          </p>
        </div>
        <Badge tone={armed || serverLocked ? "buy" : telegram.lastError ? "sell" : "muted"}>
          {armed || serverLocked ? "Verrouillé" : telegram.lastError ? "Erreur" : "Ouvert"}
        </Badge>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-[var(--shadow-panel)] sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-faint">01</span>
              <h2 className="text-sm font-medium">BotFather → token</h2>
            </div>
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>
                Ouvre Telegram, cherche <span className="text-fg">@BotFather</span>
              </li>
              <li>
                Envoie <span className="font-mono text-fg">/newbot</span>, donne un nom (ex. Londres
                SMC)
              </li>
              <li>Copie le token et colle-le ici</li>
            </ol>
            <Field label="Token du bot">
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <input
                    type={showToken ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={telegram.token}
                    onChange={(e) => patchTelegram({ token: e.target.value.trim(), botName: "" })}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text").trim();
                      if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(text)) return;
                      e.preventDefault();
                      patchTelegram({ token: text, botName: "" });
                      void lock(text, telegram.chatId);
                    }}
                    placeholder="123456:AAH…"
                    className="h-11 w-full rounded-[var(--radius-sm)] border border-border bg-bg px-3 pr-12 font-mono text-sm text-fg"
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1 flex size-9 items-center justify-center text-muted hover:text-fg"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? "Masquer le token" : "Afficher le token"}
                  >
                    {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <Button
                  variant="secondary"
                  disabled={!telegram.token || busy !== null}
                  onClick={() => void verify()}
                >
                  {busy === "verify" ? "…" : "Vérifier"}
                </Button>
              </div>
            </Field>
            {telegram.botName ? (
              <p className="mt-3 text-sm text-buy">Bot reconnu : {telegram.botName}</p>
            ) : null}
          </section>

          <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-faint">02</span>
              <h2 className="text-sm font-medium">Écris au bot → chat ID</h2>
            </div>
            <p className="mb-4 text-sm text-muted">
              Ouvre la conversation avec ton bot, envoie n'importe quel texte (ex.{" "}
              <span className="text-fg">hello</span>), puis détecte. Pour un groupe, ajoute le bot
              et écris un message.
            </p>
            <Field label="Chat ID">
              <div className="flex gap-2">
                <input
                  value={telegram.chatId}
                  onChange={(e) => patchTelegram({ chatId: e.target.value.trim() })}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData("text").trim();
                    if (!/^-?\d{5,}$/.test(text) || !telegram.token.trim()) return;
                    e.preventDefault();
                    patchTelegram({ chatId: text });
                    void lock(telegram.token, text);
                  }}
                  placeholder="-100… ou 123456789"
                  className="h-11 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-border bg-bg px-3 font-mono text-sm text-fg"
                />
                <Button
                  variant="secondary"
                  disabled={!telegram.token || busy !== null}
                  onClick={() => void detect()}
                >
                  {busy === "detect" ? "…" : "Détecter"}
                </Button>
              </div>
            </Field>
            {chats.length > 1 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {chats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => patchTelegram({ chatId: c.id })}
                    className={cn(
                      "h-11 rounded-full border px-3 text-xs",
                      telegram.chatId === c.id
                        ? "border-accent bg-session-soft text-fg"
                        : "border-border text-muted hover:text-fg",
                    )}
                  >
                    {c.title}
                    <span className="ml-2 font-mono text-faint">{c.id}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-faint">03</span>
              <h2 className="text-sm font-medium">Armer · tester</h2>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setGrades("a3")}
                  className={cn(
                    "h-11 rounded-full border px-4 text-sm",
                    telegram.grades === "a3"
                      ? "border-buy/40 bg-buy/10 text-buy"
                      : "border-border text-muted hover:text-fg",
                  )}
                >
                  A+++ uniquement
                </button>
                <button
                  type="button"
                  onClick={() => setGrades("a2a3")}
                  className={cn(
                    "h-11 rounded-full border px-4 text-sm",
                    telegram.grades === "a2a3"
                      ? "border-fib/40 bg-fib/10 text-fib"
                      : "border-border text-muted hover:text-fg",
                  )}
                >
                  A+++ et A++
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={telegram.enabled || serverLocked ? "buy" : "primary"}
                  disabled={busy !== null || (!telegram.enabled && !serverLocked && !telegram.token.trim())}
                  onClick={() => {
                    if (telegram.enabled || serverLocked) void unlock();
                    else void lock();
                  }}
                >
                  <Bell />
                  {busy === "lock"
                    ? "Verrouillage…"
                    : telegram.enabled || serverLocked
                      ? "Verrouillé — cliquer pour couper"
                      : "Verrouiller et recevoir hors ligne"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={!telegram.token || !telegram.chatId || busy !== null}
                  onClick={() => void test()}
                >
                  <Send />
                  {busy === "test" ? "Envoi…" : "Message test"}
                </Button>
                <Button
                  variant="ghost"
                  disabled={!telegram.token || !telegram.chatId || busy !== null}
                  onClick={() => void sendLast()}
                >
                  {busy === "last" ? "Envoi…" : "Envoyer le dernier du journal"}
                </Button>
              </div>
              <p className="text-xs text-muted">
                {serverLocked
                  ? `Serveur verrouillé${serverTail ? ` · chat …${serverTail}` : ""}. Tu peux fermer l'app : les tickets partent quand même.`
                  : "Colle le token (et écris hello au bot). Le verrou enregistre le bot : plus besoin de rester connecté."}{" "}
                Paire affichée : {getPair(pair).label}.
              </p>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted">
              <Shield className="size-4" />
              État
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Bot</dt>
                <dd>{telegram.botName || "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Chat</dt>
                <dd className="font-mono tabular-nums">{telegram.chatId || "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-faint">Dernier scan</dt>
                <dd className="font-mono tabular-nums">
                  {telegram.lastScanAt
                    ? new Date(telegram.lastScanAt).toLocaleTimeString("fr-FR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })
                    : "—"}
                </dd>
              </div>
            </dl>
            {telegram.lastError ? (
              <p className="mt-3 text-xs text-sell">{telegram.lastError}</p>
            ) : (
              <p className="mt-3 text-xs text-muted">
                {serverLocked
                  ? "Verrou actif. Le scan tourne sans toi, environ toutes les 2 minutes."
                  : "Rien n'est verrouillé tant que le token n'est pas collé."}
              </p>
            )}
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-medium text-muted">Journal d'envoi</h2>
              {telegram.log.length > 0 ? (
                <button
                  type="button"
                  className="h-11 px-2 text-xs text-muted hover:text-fg"
                  onClick={clearAlertLog}
                >
                  Vider
                </button>
              ) : null}
            </div>
            {telegram.log.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">
                Vide. Un test ou un A+++ apparaîtra ici.
              </p>
            ) : (
              <ul className="max-h-80 overflow-auto">
                {telegram.log.map((row) => {
                  const info = getPair(row.pair);
                  return (
                    <li key={row.id} className="border-b border-border px-4 py-2.5 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={row.side === "buy" ? "text-buy" : "text-sell"}>
                          {row.side.toUpperCase()} {row.grade}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] uppercase tracking-wider",
                            row.status === "sent" ? "text-buy" : "text-sell",
                          )}
                        >
                          {row.status === "sent" ? "OK" : "Erreur"}
                        </span>
                      </div>
                      <div className="font-mono text-xs tabular-nums text-faint">
                        {info.label} · {formatStamp(Math.floor(row.at / 1000))} ·{" "}
                        {formatPrice(row.entry, info.digits)}
                      </div>
                      {row.entry ? (
                        <div className="mt-2">
                          <CopyMt5Button
                            pair={row.pair}
                            setup={levelsToSetup({
                              side: row.side,
                              grade: row.grade,
                              time: Math.floor(row.at / 1000),
                              entry: row.entry,
                              sl: row.sl,
                              tp: row.tp,
                            })}
                            timeframe={timeframe}
                          />
                        </div>
                      ) : null}
                      {row.error ? <p className="mt-1 text-xs text-sell">{row.error}</p> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

import { useState } from "react";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dispatchTelegramSetup } from "@/lib/telegram/dispatch";
import { useAppStore } from "@/lib/store";
import type { Setup } from "@/lib/smc/types";
import type { PairId } from "@/lib/market/pairs";

export function SendTelegramButton({
  pair,
  setup,
  label = "Telegram",
  full = false,
}: {
  pair: PairId;
  setup: Setup;
  label?: string;
  full?: boolean;
}) {
  const token = useAppStore((s) => s.telegram.token);
  const chatId = useAppStore((s) => s.telegram.chatId);
  const sessionStart = useAppStore((s) => s.config.sessionStart);
  const sessionEnd = useAppStore((s) => s.config.sessionEnd);
  const timeframe = useAppStore((s) => s.timeframe);
  const [busy, setBusy] = useState(false);
  const ready = token.trim().length > 0 && chatId.trim().length > 0;

  const send = async () => {
    if (!ready) {
      toast.error("Configure Telegram dans Alertes d'abord.");
      return;
    }
    setBusy(true);
    try {
      const result = await dispatchTelegramSetup({
        pair,
        setup,
        token,
        chatId,
        sessionStart,
        sessionEnd,
        timeframe,
      });
      if (result.ok) toast.success("Alerte envoyée sur Telegram.");
      else toast.error(result.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className={full ? "w-full" : undefined}
      disabled={busy}
      onClick={() => void send()}
    >
      <Send />
      {busy ? "Envoi…" : label}
    </Button>
  );
}

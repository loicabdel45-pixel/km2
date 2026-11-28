import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { useTelegramWatch } from "@/lib/telegram/watch";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function TelegramArm() {
  const enabled = useAppStore((s) => s.telegram.enabled);
  const token = useAppStore((s) => s.telegram.token);
  const chatId = useAppStore((s) => s.telegram.chatId);
  const lastError = useAppStore((s) => s.telegram.lastError);
  const armed = enabled && token.trim().length > 0 && chatId.trim().length > 0;

  return (
    <Link
      to="/alertes"
      title={armed ? "Telegram verrouillé — signaux même hors ligne" : "Coller le token Telegram"}
      className={cn(
        "relative flex size-11 items-center justify-center rounded-[var(--radius-sm)] border transition-colors duration-150",
        armed
          ? "border-session/40 bg-session-soft text-accent"
          : "border-border bg-surface-2 text-muted hover:text-fg",
      )}
    >
      <Bell className="size-4" />
      <span
        className={cn(
          "absolute right-2 top-2 size-1.5 rounded-full",
          lastError ? "bg-sell" : armed ? "live-dot bg-buy" : "bg-faint",
        )}
      />
    </Link>
  );
}

export function TelegramWatchHost() {
  useTelegramWatch();
  return null;
}

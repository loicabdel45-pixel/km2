import { useEffect, useState } from "react";
import { formatDoualaClock } from "@/lib/smc/time";
import { killzoneAt, killzoneLabel } from "@/lib/smc/ict";
import { cn } from "@/lib/utils";

export function SessionClock({ start: _start, end: _end }: { start: number; end: number }) {
  const [now, setNow] = useState<{
    label: string;
    zone: string;
  } | null>(null);

  useEffect(() => {
    const tick = () => {
      const clock = formatDoualaClock();
      const unix = Math.floor(Date.now() / 1000);
      setNow({
        label: clock.label,
        zone: killzoneLabel(killzoneAt(unix)),
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <div className="font-mono text-sm tabular-nums tracking-tight text-fg">
          {now?.label ?? "--:--:--"}
        </div>
        <div className="text-[10px] uppercase tracking-[0.16em] text-faint">Douala GMT+1</div>
      </div>
      <div className="flex h-11 items-center gap-2 rounded-full border border-session/40 bg-session-soft px-3">
        <span className="live-dot size-2 rounded-full bg-buy" />
        <div className="leading-tight">
          <div className="text-xs font-medium text-accent">Robot 24h</div>
          <div className="text-[10px] tabular-nums text-faint">{now?.zone ?? "ICT"}</div>
        </div>
      </div>
    </div>
  );
}

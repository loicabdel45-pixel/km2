import { createFileRoute } from "@tanstack/react-router";
import { useAppStore } from "@/lib/store";
import { formatStamp } from "@/lib/smc/time";
import { formatPrice, getPair } from "@/lib/market/pairs";
import { Button } from "@/components/ui/button";
import { CopyMt5Button } from "@/components/mt5-ticket";
import { levelsToSetup } from "@/lib/mt5/ticket";

export const Route = createFileRoute("/journal")({ component: JournalPage });

function JournalPage() {
  const journal = useAppStore((s) => s.journal);
  const timeframe = useAppStore((s) => s.timeframe);
  const updateJournal = useAppStore((s) => s.updateJournal);
  const removeJournal = useAppStore((s) => s.removeJournal);

  return (
    <main className="flex flex-col gap-5">
      <section>
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Carnet</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">Journal des positions</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Chaque trade du robot 24h atterrit ici. Copie le ticket et colle-le
          dans MT5 → Nouvel ordre.
        </p>
      </section>

      {journal.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface px-4 py-16 text-center text-sm text-muted">
          Vide. Dès qu'un ordre live est validé, il apparaît ici avec le bouton Copier MT5.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {journal.map((j) => {
            const pair = getPair(j.pair);
            const setup = levelsToSetup({
              side: j.side,
              grade: j.grade,
              time: j.time,
              entry: j.entry,
              sl: j.sl,
              tp: j.tp,
              note: j.note,
            });
            return (
              <li
                key={j.id}
                className="rounded-[var(--radius-lg)] border border-border bg-surface p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm">
                      <span className={j.side === "buy" ? "text-buy" : "text-sell"}>
                        {j.side.toUpperCase()} {j.grade}
                      </span>{" "}
                      <span className="text-fg">{pair.label}</span>
                    </div>
                    <div className="mt-1 font-mono text-xs tabular-nums text-muted">
                      {formatStamp(j.time)} · {formatPrice(j.entry, pair.digits)} · SL{" "}
                      {formatPrice(j.sl, pair.digits)} · TP {formatPrice(j.tp, pair.digits)}
                    </div>
                    {j.note ? <p className="mt-2 text-xs text-muted">{j.note}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(["open", "win", "loss", "be"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => updateJournal(j.id, { result: r })}
                        className={`h-11 rounded-full px-3 text-xs ${
                          j.result === r ? "bg-surface-2 text-fg" : "text-muted"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                    <Button variant="ghost" size="sm" onClick={() => removeJournal(j.id)}>
                      Retirer
                    </Button>
                  </div>
                </div>
                <div className="mt-3">
                  <CopyMt5Button pair={j.pair} setup={setup} timeframe={timeframe} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

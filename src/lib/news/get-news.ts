import { createServerFn } from "@tanstack/react-start";
import type { PairId } from "@/lib/market/pairs";
import {
  decorateEvent,
  loadCalendar,
  newsTakeForPair,
  type CalendarItem,
  type NewsTake,
} from "./calendar";

export const getNewsTake = createServerFn({ method: "POST" })
  .validator((input: { pair: PairId }) => input)
  .handler(async ({ data }) => {
    const events = await loadCalendar();
    return newsTakeForPair(events, data.pair);
  });

export type CalendarPayload = {
  source: "live" | "canon";
  take: NewsTake | null;
  events: CalendarItem[];
};

export const getCalendar = createServerFn({ method: "POST" })
  .validator((input: { pair: PairId }) => input)
  .handler(async ({ data }): Promise<CalendarPayload> => {
    const events = await loadCalendar();
    const now = Math.floor(Date.now() / 1000);
    const from = now - 6 * 3600;
    const to = now + 7 * 86400;
    const items = events
      .filter((e) => e.time >= from && e.time <= to)
      .filter((e) => e.impact !== "low")
      .map((e) => decorateEvent(e, data.pair, now))
      .sort((a, b) => a.time - b.time)
      .slice(0, 120);
    return {
      source: events.some((e) => e.source === "live") ? "live" : "canon",
      take: newsTakeForPair(events, data.pair, now),
      events: items,
    };
  });

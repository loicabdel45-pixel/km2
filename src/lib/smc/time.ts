/** Africa/Douala is UTC+1 year-round (no DST). */

const DOUALA_OFFSET_SEC = 3600;

export function doualaDate(unixSec: number): Date {
  return new Date((unixSec + DOUALA_OFFSET_SEC) * 1000);
}

export function doualaHour(unixSec: number): number {
  return doualaDate(unixSec).getUTCHours();
}

export function doualaMinute(unixSec: number): number {
  return doualaDate(unixSec).getUTCMinutes();
}

export function isInSession(
  unixSec: number,
  startHour: number,
  endHour: number,
): boolean {
  const h = doualaHour(unixSec);
  if (startHour === endHour) return false;
  if (startHour < endHour) return h >= startHour && h < endHour;
  return h >= startHour || h < endHour;
}

export function formatDoualaClock(unixMs = Date.now()): {
  hour: number;
  minute: number;
  second: number;
  label: string;
} {
  const d = new Date(unixMs + DOUALA_OFFSET_SEC * 1000);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return {
    hour,
    minute,
    second,
    label: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
  };
}

export function formatDay(unixSec: number): string {
  const d = doualaDate(unixSec);
  const dd = d.getUTCDate().toString().padStart(2, "0");
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  return `${dd}/${mm}`;
}

export function formatStamp(unixSec: number): string {
  const d = doualaDate(unixSec);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

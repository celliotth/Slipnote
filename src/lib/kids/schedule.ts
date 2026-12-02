import { DateTime } from "luxon";

export const WEEKDAYS = [
  { n: 1, short: "Mon" },
  { n: 2, short: "Tue" },
  { n: 3, short: "Wed" },
  { n: 4, short: "Thu" },
  { n: 5, short: "Fri" },
  { n: 6, short: "Sat" },
  { n: 7, short: "Sun" },
] as const;

export const ALL_DAYS = "1,2,3,4,5,6,7";

/** "1,3,5" -> [1,3,5]; anything unreadable counts as every day. */
export function parseDays(days: string | null | undefined): number[] {
  const list = (days ?? "")
    .split(",")
    .map((d) => Number(d.trim()))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  return list.length > 0 ? [...new Set(list)].sort() : [1, 2, 3, 4, 5, 6, 7];
}

export function normalizeDays(days: number[]): string {
  const clean = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort();
  return (clean.length > 0 ? clean : [1, 2, 3, 4, 5, 6, 7]).join(",");
}

/** Is a chore with this schedule due on the household's current weekday? */
export function choreDueToday(days: string | null | undefined, timeZone: string, now = new Date()): boolean {
  const weekday = DateTime.fromJSDate(now, { zone: timeZone }).weekday;
  return parseDays(days).includes(weekday);
}

export function describeDays(days: string | null | undefined): string {
  const list = parseDays(days);
  if (list.length === 7) return "Every day";
  if (list.join(",") === "1,2,3,4,5") return "Weekdays";
  if (list.join(",") === "6,7") return "Weekends";
  return list.map((n) => WEEKDAYS[n - 1]!.short).join(", ");
}

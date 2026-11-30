import { DateTime } from "luxon";
import { householdLocalClock } from "@/lib/print/household-time";

export function zonedDayRange(
  timeZone: string,
  ref = new Date(),
): { startUtc: Date; endUtc: Date; localDate: string } {
  const { localDate } = householdLocalClock(ref, timeZone);
  const startUtc = DateTime.fromISO(localDate, { zone: timeZone }).startOf("day").toUTC().toJSDate();
  const endUtc = DateTime.fromISO(localDate, { zone: timeZone }).endOf("day").toUTC().toJSDate();
  return { startUtc, endUtc, localDate };
}

export function formatEventTimeInZone(
  start: Date,
  end: Date,
  allDay: boolean,
  timeZone: string,
): string {
  if (allDay) return "All day";
  const s = DateTime.fromJSDate(start, { zone: "utc" }).setZone(timeZone);
  const e = DateTime.fromJSDate(end, { zone: "utc" }).setZone(timeZone);
  if (s.hasSame(e, "day")) {
    return `${s.toFormat("h:mm a")}–${e.toFormat("h:mm a")}`;
  }
  return `${s.toFormat("h:mm a")}`;
}
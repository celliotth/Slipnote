import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { formatEventTimeInZone } from "@/lib/calendar/local-day";
import { calendarColor } from "./screen-care";

export interface HubEvent {
  id: string;
  title: string;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timeLabel: string;
  calendar: string;
  color: string;
}

export interface HubDay {
  /** yyyy-MM-dd in the household's time zone. */
  date: string;
  label: string;
  events: HubEvent[];
}

/**
 * Shared calendars marked "On TV", grouped by household day. Private calendars never reach the TV:
 * it hangs in a room anyone can walk through.
 */
export async function hubCalendarDays(householdId: string, timeZone: string, days: number, now = new Date()) {
  const sources = await prisma.calendarSource.findMany({
    where: { householdId, visibility: "SHARED", showOnHub: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true, color: true },
  });
  const colorOf = new Map(sources.map((s, i) => [s.id, calendarColor(s.color, i)]));
  const labelOf = new Map(sources.map((s) => [s.id, s.label]));
  const first = DateTime.fromJSDate(now, { zone: timeZone }).startOf("day");
  const last = first.plus({ days });
  const rows = sources.length
    ? await prisma.calendarEventCache.findMany({
        where: {
          sourceId: { in: sources.map((s) => s.id) },
          startAt: { lt: last.toUTC().toJSDate() },
          endAt: { gt: first.toUTC().toJSDate() },
        },
        orderBy: [{ startAt: "asc" }],
        take: 600,
      })
    : [];

  const out: HubDay[] = [];
  for (let i = 0; i < days; i++) {
    const dayStart = first.plus({ days: i });
    const dayEnd = dayStart.plus({ days: 1 });
    const events = rows
      .filter((r) => r.startAt < dayEnd.toUTC().toJSDate() && r.endAt > dayStart.toUTC().toJSDate())
      .map((r) => ({
        id: `${r.id}:${i}`,
        title: r.title,
        location: r.location,
        startAt: r.startAt.toISOString(),
        endAt: r.endAt.toISOString(),
        allDay: r.allDay,
        timeLabel: formatEventTimeInZone(r.startAt, r.endAt, r.allDay, timeZone),
        calendar: labelOf.get(r.sourceId) ?? "",
        color: colorOf.get(r.sourceId) ?? calendarColor("", 0),
      }))
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt.localeCompare(b.startAt));
    out.push({
      date: dayStart.toISODate()!,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : dayStart.toFormat("cccc"),
      events,
    });
  }
  return {
    days: out,
    calendars: sources.map((s) => ({ name: s.label, color: colorOf.get(s.id)! })),
  };
}

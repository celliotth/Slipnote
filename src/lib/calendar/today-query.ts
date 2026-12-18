import { dedupeEvents } from "./dedupe";
import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { formatEventTimeInZone, zonedDayRange } from "./local-day";
import type { TodayCalendarEvent } from "./types";
import {
  calendarEventWhereVisibleToUser,
  calendarSourceWhereSharedHousehold,
} from "./visibility";

export async function fetchTodayCalendarEventsForUser(
  householdId: string,
  userId: string,
  timeZone: string,
  now = new Date(),
): Promise<TodayCalendarEvent[]> {
  const { startUtc, endUtc } = zonedDayRange(timeZone, now);
  const rows = await prisma.calendarEventCache.findMany({
    where: {
      ...calendarEventWhereVisibleToUser(householdId, userId),
      startAt: { lt: endUtc },
      endAt: { gt: startUtc },
    },
    include: {
      source: { include: { user: { select: { name: true } } } },
    },
    orderBy: [{ allDay: "desc" }, { startAt: "asc" }, { source: { createdAt: "asc" } }, { id: "asc" }],
  });

  return dedupeEvents(rows, timeZone).map((r) => ({
    id: r.id,
    title: r.title,
    location: r.location,
    startAt: r.startAt.toISOString(),
    endAt: r.endAt.toISOString(),
    allDay: r.allDay,
    timeLabel: formatEventTimeInZone(r.startAt, r.endAt, r.allDay, timeZone),
    sourceLabel: r.source.label,
    visibility: r.source.visibility,
    ownerName: r.source.user.name,
  }));
}

export async function fetchTodayCalendarEventsForHousehold(
  householdId: string,
  timeZone: string,
  now = new Date(),
): Promise<TodayCalendarEvent[]> {
  const { startUtc, endUtc } = zonedDayRange(timeZone, now);
  const rows = await prisma.calendarEventCache.findMany({
    where: {
      source: calendarSourceWhereSharedHousehold(householdId),
      startAt: { lt: endUtc },
      endAt: { gt: startUtc },
    },
    include: {
      source: { include: { user: { select: { name: true } } } },
    },
    orderBy: [{ allDay: "desc" }, { startAt: "asc" }, { source: { createdAt: "asc" } }, { id: "asc" }],
  });

  return dedupeEvents(rows, timeZone).map((r) => ({
    id: r.id,
    title: r.title,
    location: r.location,
    startAt: r.startAt.toISOString(),
    endAt: r.endAt.toISOString(),
    allDay: r.allDay,
    timeLabel: formatEventTimeInZone(r.startAt, r.endAt, r.allDay, timeZone),
    sourceLabel: r.source.label,
    visibility: r.source.visibility,
    ownerName: r.source.user.name,
  }));
}

export function todayEventsForReceipt(events: TodayCalendarEvent[]) {
  return events.map((e) => ({
    timeLabel: e.timeLabel,
    title: e.title,
    location: e.location,
  }));
}

export interface UpcomingDay {
  date: string;
  events: { id: string; title: string; timeLabel: string; allDay: boolean; location: string | null }[];
}

/** The next `days` calendar days (starting today) with the events on each, in the household's time zone. */
export async function fetchUpcomingEventsForUser(
  householdId: string,
  userId: string,
  timeZone: string,
  days = 14,
  now = new Date(),
): Promise<UpcomingDay[]> {
  const first = DateTime.fromJSDate(now, { zone: timeZone }).startOf("day");
  const startUtc = first.toUTC().toJSDate();
  const endUtc = first.plus({ days }).toUTC().toJSDate();
  const rows = await prisma.calendarEventCache.findMany({
    where: { ...calendarEventWhereVisibleToUser(householdId, userId), startAt: { lt: endUtc }, endAt: { gt: startUtc } },
    orderBy: [{ allDay: "desc" }, { startAt: "asc" }, { source: { createdAt: "asc" } }, { id: "asc" }],
  });
  const unique = dedupeEvents(rows, timeZone);
  const out: UpcomingDay[] = [];
  for (let i = 0; i < days; i++) {
    const day = first.plus({ days: i });
    const dayStart = day.toUTC().toJSDate();
    const dayEnd = day.plus({ days: 1 }).toUTC().toJSDate();
    out.push({
      date: day.toISODate()!,
      events: unique
        .filter((r) => r.startAt < dayEnd && r.endAt > dayStart)
        .map((r) => ({
          id: r.id,
          title: r.title,
          location: r.location,
          allDay: r.allDay,
          timeLabel: formatEventTimeInZone(r.startAt, r.endAt, r.allDay, timeZone),
        })),
    });
  }
  return out;
}

/** How many upcoming events each calendar has stored, so an empty calendar is visible as such. */
export async function countUpcomingBySource(sourceIds: string[]): Promise<Record<string, number>> {
  if (sourceIds.length === 0) return {};
  const groups = await prisma.calendarEventCache.groupBy({
    by: ["sourceId"],
    where: { sourceId: { in: sourceIds }, endAt: { gt: new Date() } },
    _count: { _all: true },
  });
  return Object.fromEntries(groups.map((g) => [g.sourceId, g._count._all]));
}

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
    orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
  });

  return rows.map((r) => ({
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
    orderBy: [{ allDay: "desc" }, { startAt: "asc" }],
  });

  return rows.map((r) => ({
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
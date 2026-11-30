import { formatTodayCombinedReceipt } from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import { prisma } from "@/lib/db";
import { fetchTodayOpenItems, fetchTodayOpenItemsForHousehold, todayRowsForReceipt } from "@/lib/todos/today-items";
import {
  fetchTodayCalendarEventsForHousehold,
  fetchTodayCalendarEventsForUser,
  todayEventsForReceipt,
} from "./today-query";
import { householdLocalClock } from "@/lib/print/household-time";
import type { ReceiptBuildResult } from "@slipnote/print-engine";
import { buildTodaySlipExtras } from "@/lib/morning/today-extras";

const householdMorningSelect = {
  timeZone: true,
  weatherEnabled: true,
  weatherLat: true,
  weatherLon: true,
  quoteEnabled: true,
  verseEnabled: true,
  verseBundle: true,
} as const;

export async function buildTodaySlipForUser(
  householdId: string,
  userId: string,
  columns = 48,
  now = new Date(),
): Promise<ReceiptBuildResult> {
  const household = await prisma.household.findUniqueOrThrow({
    where: { id: householdId },
    select: householdMorningSelect,
  });
  const events = await fetchTodayCalendarEventsForUser(householdId, userId, household.timeZone, now);
  const todos = await fetchTodayOpenItems(householdId, userId, now);
  const { localDate } = householdLocalClock(now, household.timeZone);
  const extras = await buildTodaySlipExtras({ ...household, now });
  return formatTodayCombinedReceipt({
    subtitle: `Today · ${localDate}`,
    columns,
    printedAt: now,
    timeZone: household.timeZone,
    events: todayEventsForReceipt(events),
    todos: todayRowsForReceipt(todos),
    extras,
  });
}

export async function buildTodaySlipForHousehold(
  householdId: string,
  columns = 48,
  now = new Date(),
): Promise<ReceiptBuildResult> {
  const household = await prisma.household.findUniqueOrThrow({
    where: { id: householdId },
    select: householdMorningSelect,
  });
  const events = await fetchTodayCalendarEventsForHousehold(householdId, household.timeZone, now);
  const todos = await fetchTodayOpenItemsForHousehold(householdId, now);
  const { localDate } = householdLocalClock(now, household.timeZone);
  const extras = await buildTodaySlipExtras({ ...household, now });
  return formatTodayCombinedReceipt({
    subtitle: `Today · ${localDate}`,
    columns,
    printedAt: now,
    timeZone: household.timeZone,
    events: todayEventsForReceipt(events),
    todos: todayRowsForReceipt(todos),
    extras,
  });
}

export async function resolvePrintColumns(householdId: string, printerId?: string) {
  if (printerId) {
    const p = await prisma.printer.findFirst({ where: { id: printerId, householdId } });
    if (p) return p.columns;
  }
  const p = await prisma.printer.findFirst({
    where: { householdId, enabled: true },
    orderBy: { createdAt: "asc" },
  });
  return p?.columns ?? defaultColumnsForWidth(80);
}
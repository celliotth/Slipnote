import { formatFamilyDailyReceipt, formatTodayCombinedReceipt } from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import { prisma } from "@/lib/db";
import { fetchTodayOpenItems, fetchTodayOpenItemsWithAssignee, todayRowsForReceipt } from "@/lib/todos/today-items";
import {
  fetchTodayCalendarEventsForHousehold,
  fetchTodayCalendarEventsForUser,
  todayEventsForReceipt,
} from "./today-query";
import { householdLocalClock } from "@/lib/print/household-time";
import { choreDueToday } from "@/lib/kids/schedule";
import { zonedDayRange } from "./local-day";
import { childProfileForUser, choresForToday } from "@/lib/kids/profile-for-user";
import { countCompletedYesterday } from "@/lib/print/yesterday";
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
  const extras = await buildTodaySlipExtras({ ...household, householdId, now });
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const child = await childProfileForUser(userId);
  const chores = child ? await choresForToday(child.id, householdId, now) : undefined;
  const completedYesterday = await countCompletedYesterday({
    householdId,
    userId,
    childId: child?.id ?? null,
    timeZone: household.timeZone,
    now,
  });
  return formatTodayCombinedReceipt({
    subtitle: `Today · ${localDate}`,
    forName: person?.name,
    chores,
    completedYesterday,
    columns,
    printedAt: now,
    timeZone: household.timeZone,
    events: todayEventsForReceipt(events),
    todos: todayRowsForReceipt(todos),
    extras,
  });
}

/**
 * The scheduled / "print today" sheet for the whole household: the family calendar, each person's
 * shared tasks, tasks nobody owns, and every child's chores for the day.
 */
export async function buildTodaySlipForHousehold(
  householdId: string,
  columns = 48,
  now = new Date(),
): Promise<ReceiptBuildResult> {
  const household = await prisma.household.findUniqueOrThrow({
    where: { id: householdId },
    select: householdMorningSelect,
  });
  const [events, items, users, kids] = await Promise.all([
    fetchTodayCalendarEventsForHousehold(householdId, household.timeZone, now),
    fetchTodayOpenItemsWithAssignee(householdId, now),
    prisma.user.findMany({ where: { householdId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.childProfile.findMany({
      where: { householdId },
      orderBy: { createdAt: "asc" },
      include: { chores: { where: { active: true }, orderBy: { createdAt: "asc" } } },
    }),
  ]);
  const { startUtc, endUtc } = zonedDayRange(household.timeZone, now);
  const doneToday = new Set(
    (
      await prisma.choreCompletion.findMany({
        where: { child: { householdId }, completedAt: { gte: startUtc, lt: endUtc } },
        select: { choreId: true },
      })
    ).map((c) => c.choreId),
  );
  const { localDate } = householdLocalClock(now, household.timeZone);
  const extras = await buildTodaySlipExtras({ ...household, householdId, now });
  const completedYesterday = await countCompletedYesterday({ householdId, timeZone: household.timeZone, now });

  return formatFamilyDailyReceipt({
    completedYesterday,
    columns,
    printedAt: now,
    timeZone: household.timeZone,
    localDate,
    events: todayEventsForReceipt(events),
    people: users.map((u) => ({
      name: u.name,
      todos: todayRowsForReceipt(items.filter((i) => i.assigneeId === u.id)),
    })),
    everyone: todayRowsForReceipt(items.filter((i) => !i.assigneeId || !users.some((u) => u.id === i.assigneeId))),
    kids: kids.map((k) => ({
      name: k.name,
      chores: k.chores.filter((c) => choreDueToday(c.days, household.timeZone, now)).map((c) => ({ title: c.title, points: c.points, done: doneToday.has(c.id) })),
    })),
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
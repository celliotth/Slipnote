import type { Prisma, Visibility } from "@prisma/client";

export function calendarSourceWhereVisibleToUser(
  householdId: string,
  userId: string,
): Prisma.CalendarSourceWhereInput {
  return {
    householdId,
    OR: [{ visibility: "SHARED" }, { visibility: "PRIVATE", userId }],
  };
}

export function calendarEventWhereVisibleToUser(
  householdId: string,
  userId: string,
): Prisma.CalendarEventCacheWhereInput {
  return {
    source: calendarSourceWhereVisibleToUser(householdId, userId),
  };
}

/** Household daily print: shared sources only. */
export function calendarSourceWhereSharedHousehold(householdId: string): Prisma.CalendarSourceWhereInput {
  return { householdId, visibility: "SHARED" as Visibility };
}
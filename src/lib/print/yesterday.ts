import { prisma } from "@/lib/db";
import { zonedDayRange } from "@/lib/calendar/local-day";

/** The local calendar day before `now`, as a UTC range (right across daylight-saving changes). */
export function yesterdayRange(timeZone: string, now = new Date()): { startUtc: Date; endUtc: Date } {
  const { startUtc } = zonedDayRange(timeZone, now);
  // Half a day before midnight is always inside yesterday, however long that day was.
  return zonedDayRange(timeZone, new Date(startUtc.getTime() - 12 * 3_600_000));
}

/**
 * How many tasks were finished yesterday: to-dos ticked off plus chores done.
 * For one person, pass their user id (and their child profile id, if they have chores).
 * With neither, it counts the whole household.
 */
export async function countCompletedYesterday(input: {
  householdId: string;
  timeZone: string;
  userId?: string;
  childId?: string | null;
  now?: Date;
}): Promise<number> {
  const { startUtc, endUtc } = yesterdayRange(input.timeZone, input.now);
  const when = { gte: startUtc, lte: endUtc };
  const wholeHousehold = !input.userId;
  const [tasks, chores] = await Promise.all([
    prisma.todoCompletion.count({
      where: {
        completedAt: when,
        item: { list: { householdId: input.householdId } },
        ...(wholeHousehold ? {} : { userId: input.userId }),
      },
    }),
    wholeHousehold || input.childId
      ? prisma.choreCompletion.count({
          where: {
            completedAt: when,
            child: { householdId: input.householdId },
            ...(wholeHousehold ? {} : { childId: input.childId! }),
          },
        })
      : Promise.resolve(0),
  ]);
  return tasks + chores;
}

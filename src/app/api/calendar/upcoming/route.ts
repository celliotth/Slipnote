import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { fetchUpcomingEventsForUser } from "@/lib/calendar/today-query";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const household = await prisma.household.findUniqueOrThrow({
    where: { id: auth.session!.householdId },
    select: { timeZone: true },
  });
  const [days, sources] = await Promise.all([
    fetchUpcomingEventsForUser(auth.session!.householdId, auth.session!.userId, household.timeZone, 14),
    prisma.calendarSource.count({ where: { householdId: auth.session!.householdId } }),
  ]);
  return jsonOk({ timeZone: household.timeZone, days, hasCalendars: sources > 0 });
}

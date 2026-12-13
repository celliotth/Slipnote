import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { hubColorsFor } from "@/lib/hub/calendar";
import { googleCalendarConfig } from "@/config/google-calendar";
import { countUpcomingBySource, fetchTodayCalendarEventsForUser } from "@/lib/calendar/today-query";
import { fetchTodayOpenItems } from "@/lib/todos/today-items";
import { householdLocalClock } from "@/lib/print/household-time";
import { isItemComplete } from "@/lib/todos/status";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;

  const household = await prisma.household.findUniqueOrThrow({
    where: { id: auth.session!.householdId },
    select: { timeZone: true },
  });
  const now = new Date();
  const { localDate } = householdLocalClock(now, household.timeZone);

  const [events, todos, sources] = await Promise.all([
    fetchTodayCalendarEventsForUser(
      auth.session!.householdId,
      auth.session!.userId,
      household.timeZone,
      now,
    ),
    fetchTodayOpenItems(auth.session!.householdId, auth.session!.userId, now),
    prisma.calendarSource.findMany({
      where: { userId: auth.session!.userId },
      select: {
        id: true,
        label: true,
        type: true,
        visibility: true,
        lastSyncAt: true,
        syncError: true,
        color: true,
        showOnHub: true,
        hubKind: true,
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const [counts, tvColors] = await Promise.all([
    countUpcomingBySource(sources.map((x) => x.id)),
    hubColorsFor(auth.session!.householdId, sources.map((x) => x.id)),
  ]);

  return jsonOk({
    localDate,
    timeZone: household.timeZone,
    googleCalendarEnabled: googleCalendarConfig.enabled,
    sources: sources.map((x) => ({ ...x, eventCount: counts[x.id] ?? 0, tvColor: tvColors[x.id] })),
    events,
    todos: todos.map((t) => ({
      ...t,
      done: isItemComplete(t.status),
      dueAt: t.dueAt?.toISOString() ?? null,
    })),
  });
}
import { prisma } from "@/lib/db";
import { zonedDayRange } from "@/lib/calendar/local-day";
import { choreDueToday } from "./schedule";

/**
 * The child profile (chores, points) that belongs to a signed-in person.
 * If none is linked yet, an unlinked profile with the same name as the account (or its sign-in name)
 * is linked automatically, so a parent who adds "Ocho" as a child and as a person does not have to
 * connect them by hand.
 */
export async function childProfileForUser(userId: string) {
  const linked = await prisma.childProfile.findUnique({ where: { userId } });
  if (linked) return linked;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, householdId: true },
  });
  if (!user) return null;
  const wanted = new Set([user.name.trim().toLowerCase(), user.email.trim().toLowerCase()]);
  const candidates = await prisma.childProfile.findMany({
    where: { householdId: user.householdId, userId: null },
  });
  const match = candidates.find((c) => wanted.has(c.name.trim().toLowerCase()));
  if (!match) return null;
  return prisma.childProfile.update({ where: { id: match.id }, data: { userId } });
}

/** Active chores for a child, each marked done if it was completed today (in the household's time zone). */
export async function choresForToday(childId: string, householdId: string, now = new Date()) {
  const household = await prisma.household.findUnique({ where: { id: householdId }, select: { timeZone: true } });
  const { startUtc, endUtc } = zonedDayRange(household?.timeZone ?? "America/Chicago", now);
  const [chores, done] = await Promise.all([
    prisma.choreAssignment.findMany({ where: { childId, active: true }, orderBy: { createdAt: "asc" } }),
    prisma.choreCompletion.findMany({
      where: { childId, completedAt: { gte: startUtc, lt: endUtc } },
      select: { choreId: true },
    }),
  ]);
  const doneIds = new Set(done.map((d) => d.choreId));
  const zone = household?.timeZone ?? "America/Chicago";
  return chores
    .filter((c) => choreDueToday(c.days, zone, now))
    .map((c) => ({ id: c.id, title: c.title, points: c.points, done: doneIds.has(c.id) }));
}

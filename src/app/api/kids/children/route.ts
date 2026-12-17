import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { parseDays } from "@/lib/kids/schedule";
import { hashPassword } from "@/lib/auth/password";
import { zonedDayRange } from "@/lib/calendar/local-day";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const children = await prisma.childProfile.findMany({
    where: { householdId: auth.session!.householdId },
    include: {
      chores: { where: { active: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
  // Chores ticked off today (household time zone), so the page shows them as done after a refresh.
  const household = await prisma.household.findUnique({
    where: { id: auth.session!.householdId },
    select: { timeZone: true },
  });
  const { startUtc, endUtc } = zonedDayRange(household?.timeZone || "America/Chicago", new Date());
  const doneToday = new Set(
    (
      await prisma.choreCompletion.findMany({
        where: { childId: { in: children.map((c) => c.id) }, completedAt: { gte: startUtc, lt: endUtc } },
        select: { choreId: true },
      })
    ).map((d) => d.choreId),
  );
  return jsonOk({
    children: children.map((c) => ({
      id: c.id,
      name: c.name,
      points: c.points,
      streak: c.streak,
      hasPin: Boolean(c.pinHash),
      chores: c.chores.map((ch) => ({
        id: ch.id,
        title: ch.title,
        points: ch.points,
        days: parseDays(ch.days),
        doneToday: doneToday.has(ch.id),
      })),
    })),
  });
}

const createSchema = z.object({
  name: z.string().min(1).max(40),
  /** Leave out for no check-off PIN (the default). */
  pin: z.string().regex(/^\d{4,8}$/, "A PIN is 4 to 8 digits").optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid child", 400);
  const pinHash = parsed.data.pin ? await hashPassword(parsed.data.pin) : null;
  const child = await prisma.childProfile.create({
    data: {
      householdId: auth.session!.householdId,
      name: parsed.data.name,
      pinHash,
    },
  });
  return jsonOk({
    child: { id: child.id, name: child.name, points: child.points, streak: child.streak, hasPin: Boolean(pinHash) },
  });
}
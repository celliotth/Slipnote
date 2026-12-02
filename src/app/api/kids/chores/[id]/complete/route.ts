import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { verifyChildPin } from "@/lib/kids/pin-gate";
import { childProfileForUser } from "@/lib/kids/profile-for-user";
import { choreDueToday, describeDays } from "@/lib/kids/schedule";
import { zonedDayRange } from "@/lib/calendar/local-day";

const bodySchema = z.object({
  pin: z.string().min(4).max(12).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return jsonError("Invalid request", 400);

  const chore = await prisma.choreAssignment.findFirst({
    where: { id, householdId: auth.session!.householdId, active: true },
    include: { child: true },
  });
  if (!chore) return jsonError("Not found", 404);

  // Someone signed in as this child is already identified; no extra PIN. A child account can only
  // tick off its own chores. Parents and family members can tick any child's chores (with the
  // child's check-off PIN, if one is set).
  const mine = await childProfileForUser(auth.session!.userId);
  const isOwn = mine?.id === chore.childId;
  const me = await prisma.user.findUnique({ where: { id: auth.session!.userId }, select: { role: true } });
  if (me?.role === "CHILD" && !isOwn) return jsonError("That chore isn't yours", 403);
  if (!isOwn) {
    // A PIN has few combinations: 5 wrong tries in 15 minutes locks check-off for that child.
    const key = `chorepin:${chore.childId}`;
    const wrong = await prisma.loginAttempt.count({
      where: { email: key, success: false, createdAt: { gte: new Date(Date.now() - 15 * 60_000) } },
    });
    if (wrong >= 5) return jsonError("Too many wrong PINs. Try again in 15 minutes.", 429);
    const pinOk = await verifyChildPin(chore.child.pinHash, parsed.data.pin);
    if (!pinOk) {
      await prisma.loginAttempt.create({ data: { email: key, ip: "chore-pin", success: false } });
      return jsonError("Invalid PIN", 403);
    }
  }

  // Once a day: tapping again must not earn the points twice.
  const household = await prisma.household.findUnique({
    where: { id: auth.session!.householdId },
    select: { timeZone: true },
  });
  if (!choreDueToday(chore.days, household?.timeZone ?? "America/Chicago")) {
    return jsonError(`This chore is for ${describeDays(chore.days)}, so it is not due today.`, 409);
  }
  const { startUtc, endUtc } = zonedDayRange(household?.timeZone ?? "America/Chicago", new Date());
  const already = await prisma.choreCompletion.findFirst({
    where: { choreId: chore.id, completedAt: { gte: startUtc, lt: endUtc } },
    select: { id: true },
  });
  if (already) return jsonError("Already done today", 409);

  await prisma.$transaction([
    prisma.choreCompletion.create({
      data: {
        choreId: chore.id,
        childId: chore.childId,
        userId: auth.session!.userId,
      },
    }),
    prisma.childProfile.update({
      where: { id: chore.childId },
      data: { points: { increment: chore.points }, streak: { increment: 1 } },
    }),
  ]);

  return jsonOk({ ok: true, pointsEarned: chore.points });
}
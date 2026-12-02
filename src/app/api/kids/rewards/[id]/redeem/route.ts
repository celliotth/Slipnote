import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({ childId: z.string().min(1) });

/** A parent or family member spends a child's points on a reward. */
export async function POST(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose who is redeeming", 400);
  const householdId = auth.session!.householdId;
  const [reward, child] = await Promise.all([
    prisma.reward.findFirst({ where: { id, householdId, active: true } }),
    prisma.childProfile.findFirst({ where: { id: parsed.data.childId, householdId } }),
  ]);
  if (!reward || !child) return jsonError("Not found", 404);

  // Take the points only if there are enough, in one step, so two taps cannot overspend.
  const taken = await prisma.childProfile.updateMany({
    where: { id: child.id, points: { gte: reward.cost } },
    data: { points: { decrement: reward.cost } },
  });
  if (taken.count === 0) {
    return jsonError(`${child.name} has ${child.points} points and needs ${reward.cost} for ${reward.title}.`, 409);
  }
  await prisma.rewardRedemption.create({ data: { rewardId: reward.id, childId: child.id, title: reward.title, cost: reward.cost } });
  return jsonOk({ ok: true, pointsLeft: child.points - reward.cost });
}

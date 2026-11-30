import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { verifyChildPin } from "@/lib/kids/pin-gate";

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

  const pinOk = await verifyChildPin(chore.child.pinHash, parsed.data.pin);
  if (!pinOk) return jsonError("Invalid PIN", 403);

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
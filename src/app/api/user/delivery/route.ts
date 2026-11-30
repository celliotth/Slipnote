import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  deliveryMode: z.enum(["AUTO", "PRINT_NOTIFY", "PHONE_ONLY"]).optional(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: {
      deliveryMode: true,
      presence: { select: { homeAway: true, manualHomeAway: true, manualUntil: true } },
    },
  });
  if (!user) return jsonError("Not found", 404);
  const partner = await prisma.user.findFirst({
    where: {
      householdId: auth.session!.householdId,
      id: { not: auth.session!.userId },
    },
    select: { id: true, name: true, email: true },
  });
  return jsonOk({ deliveryMode: user.deliveryMode, presence: user.presence, partner });
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid", 400);
  const user = await prisma.user.update({
    where: { id: auth.session!.userId },
    data: { deliveryMode: parsed.data.deliveryMode },
    select: { deliveryMode: true },
  });
  return jsonOk({ deliveryMode: user.deliveryMode });
}
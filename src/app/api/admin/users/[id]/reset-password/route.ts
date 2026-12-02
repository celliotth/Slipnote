import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { z } from "zod";
import { generatePin, generateTempPassword, validatePin } from "@/lib/people";
import { logEvent } from "@/lib/log";

const bodySchema = z.object({ pin: z.string().max(20).optional() });

/**
 * Give someone a new sign-in secret. Password people get a one-time password they must change;
 * PIN people get the PIN the admin types (or a generated one they must change at first sign-in).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const target = await prisma.user.findFirst({
    where: { id, householdId: auth.session!.householdId },
    select: { id: true, name: true, credentialType: true },
  });
  if (!target) return jsonError("Person not found", 404);
  const body = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return jsonError("Invalid request", 400);

  if (target.credentialType === "PIN") {
    const typed = body.data.pin?.trim();
    if (typed) {
      const bad = validatePin(typed);
      if (bad) return jsonError(bad, 400);
    }
    const pin = typed || generatePin();
    await prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(pin), mustChangePassword: !typed },
    });
    logEvent("info", "people", `${auth.user!.name} reset the PIN for ${target.name}`);
    return jsonOk(typed ? { ok: true } : { pin });
  }

  const temporaryPassword = generateTempPassword();
  await prisma.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true },
  });
  logEvent("info", "people", `${auth.user!.name} reset the password for ${target.name}`);
  return jsonOk({ temporaryPassword });
}

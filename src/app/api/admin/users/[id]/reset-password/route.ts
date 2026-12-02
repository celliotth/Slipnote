import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { generateTempPassword } from "@/lib/people";
import { logEvent } from "@/lib/log";

/** Give someone a new one-time password; they must choose their own at the next sign-in. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const target = await prisma.user.findFirst({
    where: { id, householdId: auth.session!.householdId },
    select: { id: true, name: true },
  });
  if (!target) return jsonError("Person not found", 404);

  const temporaryPassword = generateTempPassword();
  await prisma.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true },
  });
  logEvent("info", "people", `${auth.user!.name} reset the password for ${target.name}`);
  return jsonOk({ temporaryPassword });
}

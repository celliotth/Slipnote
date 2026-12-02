import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { validateSecret } from "@/lib/people";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(4).max(128),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter your current and new sign-in", 400);

  const user = await prisma.user.findUnique({ where: { id: auth.session!.userId } });
  if (!user) return jsonError("User not found", 404);

  const problem = validateSecret(user.credentialType, parsed.data.newPassword);
  if (problem) return jsonError(problem, 400);

  const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!ok) return jsonError("Current password is incorrect", 401);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(parsed.data.newPassword),
      mustChangePassword: false,
    },
  });

  return jsonOk({ ok: true });
}
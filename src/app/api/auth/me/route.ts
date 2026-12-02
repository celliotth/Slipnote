import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { ensureHouseholdAdmin } from "@/lib/auth/admin";

export async function GET() {
  const auth = await requireApiAuth(false);
  if ("error" in auth && auth.error) return auth.error;

  await ensureHouseholdAdmin(auth.session!.householdId);
  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: {
      id: true,
      name: true,
      email: true,
      householdId: true,
      mustChangePassword: true,
      role: true,
      credentialType: true,
      defaultNoteVisibility: true,
    },
  });
  if (!user) return jsonError("User not found", 404);
  return jsonOk({
    user: {
      ...user!,
      defaultNoteVisibility:
        user!.defaultNoteVisibility === "PRIVATE" ? "private" : "shared",
    },
    csrfToken: auth.session!.csrfToken,
  });
}
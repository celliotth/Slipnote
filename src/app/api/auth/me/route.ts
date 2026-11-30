import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function GET() {
  const auth = await requireApiAuth(false);
  if ("error" in auth && auth.error) return auth.error;

  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: {
      id: true,
      name: true,
      email: true,
      householdId: true,
      mustChangePassword: true,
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
import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

/** Names of everyone in the household, for "who is this for?" pickers. Names only. */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const people = await prisma.user.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  return jsonOk({ me: auth.session!.userId, people });
}

import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { displayForToken, displayTokenFromRequest } from "./displays";

/**
 * Who is asking for hub data: a paired screen (by the secret in its link) or a signed-in person
 * (so the hub can be previewed from a phone or computer).
 */
export async function hubViewer(req: Request): Promise<{ householdId: string; displayId: string | null } | null> {
  const token = displayTokenFromRequest(req);
  if (token) {
    const display = await displayForToken(token);
    return display ? { householdId: display.householdId, displayId: display.id } : null;
  }
  try {
    const session = await getSession();
    if (!session.userId || !session.householdId) return null;
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { householdId: true } });
    return user ? { householdId: user.householdId, displayId: null } : null;
  } catch {
    return null;
  }
}

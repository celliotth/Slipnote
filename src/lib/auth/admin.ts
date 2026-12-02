import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { requireApiAuth } from "./guard";

/**
 * Databases that existed before roles had nobody marked as admin. If a household has none,
 * the person who joined first becomes its admin. Cheap, and safe to call on every sign-in.
 */
export async function ensureHouseholdAdmin(householdId: string): Promise<void> {
  const admins = await prisma.user.count({ where: { householdId, role: "ADMIN" } });
  if (admins > 0) return;
  const first = await prisma.user.findFirst({ where: { householdId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (first) await prisma.user.update({ where: { id: first.id }, data: { role: "ADMIN" } });
}

type AdminAuth =
  | { error: Response; session?: undefined; user?: undefined }
  | {
      error?: undefined;
      session: { userId: string; householdId: string; csrfToken?: string };
      user: { id: string; name: string; role: "ADMIN" | "MEMBER" | "CHILD" };
    };

/** Like requireApiAuth, but only household admins get through. */
export async function requireAdminApi(requireCsrf = false): Promise<AdminAuth> {
  const auth = await requireApiAuth(requireCsrf);
  if ("error" in auth && auth.error) return { error: auth.error };
  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: { id: true, name: true, role: true },
  });
  if (!user || user.role !== "ADMIN") {
    return { error: jsonError("Only an admin can do that", 403) as Response };
  }
  return { session: auth.session!, user };
}

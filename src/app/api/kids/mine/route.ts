import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { childProfileForUser, choresForToday } from "@/lib/kids/profile-for-user";

/** The chores that belong to whoever is signed in (empty if they have no child profile). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const child = await childProfileForUser(auth.session!.userId);
  if (!child) return jsonOk({ child: null, chores: [] });
  const chores = await choresForToday(child.id, child.householdId);
  return jsonOk({
    child: { id: child.id, name: child.name, points: child.points, streak: child.streak },
    chores,
  });
}

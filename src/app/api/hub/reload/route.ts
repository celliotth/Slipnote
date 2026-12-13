import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { getHubSettings } from "@/lib/hub/settings";

/** Make every TV reload the page within a minute. */
export async function POST() {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  await getHubSettings(auth.session.householdId);
  const s = await prisma.hubSettings.update({
    where: { householdId: auth.session.householdId },
    data: { reloadVersion: { increment: 1 } },
  });
  return jsonOk({ reloadVersion: s.reloadVersion });
}

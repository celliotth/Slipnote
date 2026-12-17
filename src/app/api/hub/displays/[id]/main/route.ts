import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { readOverrides } from "@/lib/hub/display-overrides";
import { getHubSettings } from "@/lib/hub/settings";

type Params = { params: Promise<{ id: string }> };

const body = z.object({ matchOthers: z.boolean().default(false) });

/**
 * Make this the main screen: what it chose for itself becomes the TV hub settings every screen
 * starts from, and it keeps nothing of its own. With matchOthers, the other screens drop their own
 * choices too, so they look just like it.
 */
export async function POST(req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const { householdId } = auth.session;
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return jsonError("That doesn't look right", 400);
  const display = await prisma.hubDisplay.findFirst({ where: { id, householdId }, select: { overrides: true } });
  if (!display) return jsonError("Not found", 404);
  // Every choice a screen may make is also a TV hub setting, already checked when the screen saved it.
  const own = readOverrides(display.overrides);
  await getHubSettings(householdId);
  await prisma.$transaction([
    prisma.hubSettings.update({ where: { householdId }, data: own }),
    prisma.hubDisplay.updateMany({ where: { householdId, id: { not: id } }, data: { isMain: false } }),
    ...(parsed.data.matchOthers ? [prisma.hubDisplay.updateMany({ where: { householdId }, data: { overrides: "{}" } })] : []),
    prisma.hubDisplay.updateMany({ where: { id, householdId }, data: { isMain: true, overrides: "{}" } }),
  ]);
  return jsonOk({ ok: true });
}

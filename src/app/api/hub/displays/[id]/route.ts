import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { camPreset } from "@/lib/hub/cams";
import { displayOverrides, readOverrides } from "@/lib/hub/display-overrides";
import { getNest } from "@/lib/hub/nest";

type Params = { params: Promise<{ id: string }> };

/** Remove a screen: its link stops working at its next refresh. */
export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const { id } = await params;
  const { count } = await prisma.hubDisplay.deleteMany({ where: { id, householdId: auth.session.householdId } });
  if (!count) return jsonError("Not found", 404);
  return jsonOk({ ok: true });
}

const patch = z
  .object({
    name: z.string().trim().min(1).max(60),
    /** The screen's own choices; replaces what it had. {} = all the same as the main settings. */
    overrides: displayOverrides,
  })
  .partial();

/** Rename a screen or change its own choices (what it shows, its look, wake on motion…). */
export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Those screen settings don't look right", 400);
  const { name, overrides } = parsed.data;
  // A screen can turn the cam off or pick another one from the list (its own link stays shared).
  if (overrides?.cameraId && overrides.cameraId !== "custom" && !camPreset(overrides.cameraId)) {
    return jsonError("Pick a cam from the list", 400);
  }
  if (overrides && Object.keys(overrides).length) {
    const main = await prisma.hubDisplay.findFirst({ where: { id, householdId: auth.session.householdId, isMain: true }, select: { id: true } });
    if (main) return jsonError("This is the main screen: change it with the TV hub settings above.", 400);
  }
  if (overrides?.doorbellEnabled) {
    const nest = await getNest(auth.session.householdId);
    if (!nest.deviceName) return jsonError("Connect the doorbell first (TV hub, Front door).", 400);
  }
  const changingOverrides = Boolean(overrides && Object.keys(overrides).length);
  const { count } = await prisma.hubDisplay.updateMany({
    // Checked again as it is written: a screen made main meanwhile never gets its own choices.
    where: { id, householdId: auth.session.householdId, ...(changingOverrides ? { isMain: false } : {}) },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(overrides !== undefined ? { overrides: JSON.stringify(overrides) } : {}),
    },
  });
  if (!count) {
    if (changingOverrides && (await prisma.hubDisplay.count({ where: { id, householdId: auth.session.householdId } }))) {
      return jsonError("This is the main screen: change it with the TV hub settings above.", 400);
    }
    return jsonError("Not found", 404);
  }
  const display = await prisma.hubDisplay.findFirst({
    where: { id, householdId: auth.session.householdId },
    select: { id: true, name: true, lastSeenAt: true, createdAt: true, overrides: true },
  });
  if (!display) return jsonError("Not found", 404);
  return jsonOk({ display: { ...display, overrides: readOverrides(display.overrides) } });
}

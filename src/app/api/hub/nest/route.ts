import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { encryptAtRest } from "@/lib/crypto/secrets";
import { requireApiAuth } from "@/lib/auth/guard";
import { CLOUD_PROJECT, DEVICE_ACCESS_PROJECT, forgetNestConnection, getNest, pullNestEvents } from "@/lib/hub/nest";
import { nestStatus } from "@/lib/hub/nest-status";
import { turnOffScreenDoorbells } from "@/lib/hub/display-overrides";

const patch = z
  .object({
    clientId: z.string().trim().max(200),
    /** Write-only: stored encrypted, never returned. */
    clientSecret: z.string().trim().max(200),
    projectId: z.string().trim().max(60),
    cloudProjectId: z.string().trim().max(40),
  })
  .partial();

/** The Nest doorbell connection, for the settings page (any family member may look). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const householdId = auth.session!.householdId;
  const row = await getNest(householdId);
  // The setup page waits here for a test ring, before any TV shows the doorbell.
  void pullNestEvents(row);
  return jsonOk({ nest: nestStatus(row) });
}

/** Everything that belongs to one Google sign-in; cleared when it ends or its project changes. */
const CONNECTION_RESET = {
  tokenCiphertext: "",
  deviceName: "",
  deviceLabel: "",
  webrtc: true,
  subscription: "",
  topic: "",
  lastEventId: "",
  lastEventType: "",
  lastEventAt: null,
  lastError: "",
};

/** Save the Google project details typed on the setup page. */
export async function PATCH(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Those details don't look right", 400);
  const d = parsed.data;
  if (d.clientId && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(d.clientId)) {
    return jsonError("The client ID ends in .apps.googleusercontent.com. Copy it again from Google Cloud.", 400);
  }
  if (d.projectId && !DEVICE_ACCESS_PROJECT.test(d.projectId)) {
    return jsonError("The Device Access project ID looks like 1a2b3c4d-… (letters, numbers and dashes). Copy it again from the Device Access Console.", 400);
  }
  if (d.cloudProjectId && !CLOUD_PROJECT.test(d.cloudProjectId)) {
    return jsonError("The Google Cloud project ID is lowercase letters, numbers and dashes, like slipnote-home-123456.", 400);
  }
  const before = await getNest(auth.session.householdId);
  // A different client or Device Access project can't use the old sign-in: start that part again.
  const changed =
    (d.clientId !== undefined && d.clientId !== before.clientId) ||
    (d.clientSecret !== undefined && d.clientSecret !== "") ||
    (d.projectId !== undefined && d.projectId !== before.projectId) ||
    (d.cloudProjectId !== undefined && d.cloudProjectId !== before.cloudProjectId);
  const reset = changed && before.tokenCiphertext !== "";
  if (reset) await forgetNestConnection(before);
  if (reset) await prisma.hubSettings.updateMany({ where: { householdId: auth.session.householdId }, data: { doorbellEnabled: false } });
  if (reset) await turnOffScreenDoorbells(auth.session.householdId);
  const row = await prisma.hubNest.update({
    where: { householdId: auth.session.householdId },
    data: {
      ...(reset ? CONNECTION_RESET : {}),
      ...(d.clientId !== undefined ? { clientId: d.clientId } : {}),
      ...(d.clientSecret !== undefined ? { clientSecretCiphertext: d.clientSecret ? encryptAtRest(d.clientSecret) : "" } : {}),
      ...(d.projectId !== undefined ? { projectId: d.projectId } : {}),
      ...(d.cloudProjectId !== undefined ? { cloudProjectId: d.cloudProjectId } : {}),
    },
  });
  return jsonOk({ nest: nestStatus(row) });
}

/** Disconnect the doorbell (keeps the project details so connecting again is quick). */
export async function DELETE() {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const before = await getNest(auth.session.householdId);
  await forgetNestConnection(before);
  const row = await prisma.hubNest.update({
    where: { householdId: auth.session.householdId },
    data: CONNECTION_RESET,
  });
  await prisma.hubSettings.updateMany({ where: { householdId: auth.session.householdId }, data: { doorbellEnabled: false } });
  await turnOffScreenDoorbells(auth.session.householdId);
  return jsonOk({ nest: nestStatus(row) });
}

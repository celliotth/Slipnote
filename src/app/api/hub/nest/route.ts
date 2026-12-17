import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";
import { requireApiAuth } from "@/lib/auth/guard";
import { CLOUD_PROJECT, DEVICE_ACCESS_PROJECT, forgetNestConnection, getNest, pullNestEvents } from "@/lib/hub/nest";
import { nestStatus } from "@/lib/hub/nest-status";
import { turnOffScreenDoorbells } from "@/lib/hub/display-overrides";
import type { Prisma } from "@prisma/client";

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
  let savedSecret = "";
  try {
    savedSecret = before.clientSecretCiphertext ? decryptAtRest(before.clientSecretCiphertext) : "";
  } catch {
    savedSecret = "";
  }
  // The page never gets the secret back, so an empty box means "leave it as it is".
  const secretChanged = d.clientSecret !== undefined && d.clientSecret !== "" && d.clientSecret !== savedSecret;
  // A different client or Device Access project can't use the old sign-in: start that part again.
  const changed =
    (d.clientId !== undefined && d.clientId !== before.clientId) ||
    secretChanged ||
    (d.projectId !== undefined && d.projectId !== before.projectId) ||
    (d.cloudProjectId !== undefined && d.cloudProjectId !== before.cloudProjectId);
  const reset = changed && before.tokenCiphertext !== "";
  const householdId = auth.session.householdId;
  // The local changes land together; Google is told afterwards (best effort) using the old details.
  const row = await prisma.$transaction(async (tx) => {
    if (reset) await resetLocalConnection(tx, householdId);
    return tx.hubNest.update({
      where: { householdId },
      data: {
        ...(d.clientId !== undefined ? { clientId: d.clientId } : {}),
        ...(secretChanged ? { clientSecretCiphertext: encryptAtRest(d.clientSecret!) } : {}),
        ...(d.projectId !== undefined ? { projectId: d.projectId } : {}),
        ...(d.cloudProjectId !== undefined ? { cloudProjectId: d.cloudProjectId } : {}),
      },
    });
  });
  if (reset) await endOldConnection(before);
  return jsonOk({ nest: nestStatus(row) });
}

/** Clear the sign-in and turn the doorbell off on the TV and on every screen, in one go. */
async function resetLocalConnection(tx: Prisma.TransactionClient, householdId: string) {
  // The generation moves even when there was nothing to clear, so a sign-in already under way
  // knows it was cancelled.
  await tx.hubNest.update({ where: { householdId }, data: { ...CONNECTION_RESET, generation: { increment: 1 } } });
  await tx.hubSettings.updateMany({ where: { householdId }, data: { doorbellEnabled: false } });
  await turnOffScreenDoorbells(householdId, tx);
}

/** Disconnect the doorbell (keeps the project details so connecting again is quick). */
export async function DELETE() {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const householdId = auth.session.householdId;
  const before = await getNest(householdId);
  const row = await prisma.$transaction(async (tx) => {
    await resetLocalConnection(tx, householdId);
    return tx.hubNest.findUniqueOrThrow({ where: { householdId } });
  });
  await endOldConnection(before);
  return jsonOk({ nest: nestStatus(row) });
}

/**
 * Tell Google the old connection is over. If a new sign-in was saved meanwhile, it may use the same
 * subscription and the same grant: those are left alone.
 */
async function endOldConnection(before: Awaited<ReturnType<typeof getNest>>) {
  const now = await getNest(before.householdId).catch(() => null);
  await forgetNestConnection(before, now?.tokenCiphertext ? { subscription: now.subscription } : undefined);
}

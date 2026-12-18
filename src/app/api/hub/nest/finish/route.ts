import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { makeLimiter } from "@/lib/hub/pairing";
import {
  CLOUD_PROJECT,
  NestError,
  codeFromPasted,
  exchangeNestCode,
  forgetNestConnection,
  getNest,
  listNestDevices,
  pickDoorbell,
  saveTokens,
  setUpNestEvents,
  withNestCleanup,
} from "@/lib/hub/nest";
import { nestStatus } from "@/lib/hub/nest-status";

const schema = z.object({ pasted: z.string().max(4000) });
const allow = makeLimiter(20, 10 * 60_000);

/** A new connection starts with no events: the alert test must hear from this one. */
const FRESH_EVENTS = { lastEventId: "", lastEventType: "", lastEventAt: null };

/**
 * Finish the Google sign-in with the address Google ended on, find the doorbell, and set up the
 * events topic. Safe to run again (with a new sign-in) if a step failed.
 *
 * A working connection is only replaced once the new one is ready and saved, and the save only
 * happens if nobody disconnected or changed the project while Google was being asked.
 */
export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  if (!allow(auth.session.userId)) return jsonError("Too many tries. Wait a few minutes.", 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const code = parsed.success ? codeFromPasted(parsed.data.pasted) : null;
  if (!code) return jsonError("Paste the whole address from the Google page that opened after you clicked Allow (it starts with https://www.google.com/?code=).", 400);
  const householdId = auth.session.householdId;
  // Sign-ins, disconnects and project changes run one at a time per household: a revoke of the old
  // grant could otherwise end this sign-in's new grant, or a reset could land between the read and the save.
  return withNestCleanup(householdId, async () => {
    const row = await getNest(householdId);
    // What this sign-in started from; the save below only goes ahead if it is still the same.
    const unchanged = {
      householdId,
      clientId: row.clientId,
      clientSecretCiphertext: row.clientSecretCiphertext,
      projectId: row.projectId,
      cloudProjectId: row.cloudProjectId,
      // Not the token itself: a routine refresh rewrites it. Every connection change moves the generation.
      generation: row.generation,
    };
    try {
      const tokens = await exchangeNestCode(row, code);
      // Google only finishes the sign-in (and starts sending events) after this first device list.
      const devices = await listNestDevices(row.projectId, tokens.accessToken);
      const bell = pickDoorbell(devices);
      if (!bell && row.tokenCiphertext) {
        // A working connection stays as it is: this sign-in shared no doorbell, so it isn't saved.
        const message = "Google didn't share a doorbell. Sign in again and turn on the doorbell on Google's list. Your doorbell is still connected as before.";
        await prisma.hubNest.updateMany({ where: unchanged, data: { lastError: message } }).catch(() => undefined);
        return jsonError(message, 400);
      }
      let events: { topic: string; subscription: string } | null = null;
      let eventsError = "";
      if (!bell) {
        eventsError = "Google didn't share a doorbell. Sign in again and turn on the doorbell on Google's list.";
      } else if (CLOUD_PROJECT.test(row.cloudProjectId)) {
        try {
          events = await setUpNestEvents(row.cloudProjectId, tokens.accessToken);
        } catch (e) {
          eventsError = e instanceof NestError ? e.message : "Couldn't set up doorbell events";
        }
      } else {
        eventsError = "Add the Google Cloud project ID to get ring and motion alerts.";
      }
      // Everything is saved together. A first sign-in with no doorbell is saved with its error, so the page can say why.
      const saved = await prisma.hubNest.updateMany({
        where: unchanged,
        data: {
          ...FRESH_EVENTS,
          tokenCiphertext: saveTokens(tokens),
          deviceName: bell?.name ?? "",
          deviceLabel: bell?.label ?? "",
          webrtc: bell?.webrtc ?? true,
          topic: events?.topic ?? "",
          subscription: events?.subscription ?? "",
          lastError: eventsError,
          generation: { increment: 1 },
        },
      });
      if (saved.count === 0) {
        // Not saved. The new tokens aren't revoked: Google ends the whole grant on a revoke, which may be
        // the one the connection that won is using. They are never stored, so nothing can use them.
        return jsonError("The doorbell settings changed while Google was being asked. Start the sign-in again.", 409);
      }
      // The new connection is saved: now end the old one (keeping anything the new one uses).
      if (row.tokenCiphertext) await forgetNestConnection(row, { subscription: events?.subscription ?? "" });
      return jsonOk({ nest: nestStatus(await getNest(householdId)) });
    } catch (e) {
      const message = e instanceof NestError ? e.message : "Couldn't reach Google. Try again in a minute.";
      // The old connection (if any) is untouched; only the error is noted, and only if nothing changed meanwhile.
      await prisma.hubNest.updateMany({ where: unchanged, data: { lastError: message } }).catch(() => undefined);
      return jsonError(message, 400);
    }
  });
}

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
} from "@/lib/hub/nest";
import { nestStatus } from "@/lib/hub/nest-status";

const schema = z.object({ pasted: z.string().max(4000) });
const allow = makeLimiter(20, 10 * 60_000);

/**
 * Finish the Google sign-in with the address Google ended on, find the doorbell, and set up the
 * events topic. Safe to run again (with a new sign-in) if a step failed.
 */
export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  if (!allow(auth.session.userId)) return jsonError("Too many tries. Wait a few minutes.", 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const code = parsed.success ? codeFromPasted(parsed.data.pasted) : null;
  if (!code) return jsonError("Paste the whole address from the Google page that opened after you clicked Allow (it starts with https://www.google.com/?code=).", 400);
  const householdId = auth.session.householdId;
  const row = await getNest(householdId);
  try {
    const tokens = await exchangeNestCode(row, code);
    // A new sign-in replaces the old one: end the old one at Google too.
    if (row.tokenCiphertext) await forgetNestConnection(row);
    // Google only finishes the sign-in (and starts sending events) after this first device list.
    const devices = await listNestDevices(row.projectId, tokens.accessToken);
    const bell = pickDoorbell(devices);
    if (!bell) {
      const r = await prisma.hubNest.update({
        where: { householdId },
        data: {
          tokenCiphertext: saveTokens(tokens),
          deviceName: "",
          deviceLabel: "",
          topic: "",
          subscription: "",
          lastError: "Google didn't share a doorbell. Sign in again and turn on the doorbell on Google's list.",
        },
      });
      return jsonOk({ nest: nestStatus(r) });
    }
    let events: { topic: string; subscription: string } | null = null;
    let eventsError = "";
    if (CLOUD_PROJECT.test(row.cloudProjectId)) {
      try {
        events = await setUpNestEvents(row.cloudProjectId, tokens.accessToken);
      } catch (e) {
        eventsError = e instanceof NestError ? e.message : "Couldn't set up doorbell events";
      }
    } else {
      eventsError = "Add the Google Cloud project ID to get ring and motion alerts.";
    }
    const r = await prisma.hubNest.update({
      where: { householdId },
      // Everything is saved together, so a half-finished sign-in never leaves a token with no doorbell.
      data: {
        tokenCiphertext: saveTokens(tokens),
        deviceName: bell.name,
        deviceLabel: bell.label,
        webrtc: bell.webrtc,
        topic: events?.topic ?? "",
        subscription: events?.subscription ?? "",
        lastError: eventsError,
      },
    });
    return jsonOk({ nest: nestStatus(r) });
  } catch (e) {
    const message = e instanceof NestError ? e.message : "Couldn't reach Google. Try again in a minute.";
    await prisma.hubNest.update({ where: { householdId }, data: { lastError: message } }).catch(() => undefined);
    return jsonError(message, 400);
  }
}

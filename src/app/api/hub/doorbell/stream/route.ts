import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { hubViewer } from "@/lib/hub/auth";
import { getScreenSettings } from "@/lib/hub/display-overrides";
import { addDoorReport, doorReports } from "@/lib/hub/door-reports";
import { prisma } from "@/lib/db";
import { makeLimiter } from "@/lib/hub/pairing";
import { NestError, extendDoorStream, getNest, startDoorStream, stopDoorStream } from "@/lib/hub/nest";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), offerSdp: z.string().min(10).max(20_000) }),
  z.object({ action: z.enum(["extend", "stop"]), mediaSessionId: z.string().min(1).max(500) }),
  // A screen's account of a door view that failed, for the doorbell check to show.
  z.object({ action: z.literal("report"), text: z.string().min(1).max(8000) }),
]);
// A screen starts a stream every few minutes at most; more means something is looping.
const allowStart = makeLimiter(60, 60 * 60_000);
const allowOther = makeLimiter(120, 60 * 60_000);
const allowReport = makeLimiter(20, 60 * 60_000);

/** The latest door-view failure reports from the family's screens (signed-in users only). */
export async function GET(req: Request) {
  const viewer = await hubViewer(req);
  if (!viewer || viewer.displayId) return jsonError("Sign in first", 401);
  return jsonOk({ reports: doorReports(viewer.householdId) });
}

/**
 * The door view: the screen sends its WebRTC offer, SlipNote asks Google for the doorbell's answer,
 * and the video then goes straight from Google to the screen. Wired doorbells keep going with
 * "extend" every few minutes.
 */
export async function POST(req: Request) {
  const viewer = await hubViewer(req);
  if (!viewer) return jsonError("This screen isn't connected", 401);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Bad request", 400);
  // Reports and "stop" still work after the doorbell is turned off: a screen may be telling us why a
  // view failed, or closing a view that was already playing (so Google ends the session now).
  if (parsed.data.action === "start" || parsed.data.action === "extend") {
    const settings = await getScreenSettings(viewer.householdId, viewer.displayId);
    if (!settings.doorbellEnabled) return jsonError("The doorbell is turned off in TV hub settings", 409);
  }
  if (parsed.data.action === "report") {
    if (!allowReport(viewer.displayId ?? `user:${viewer.householdId}`)) return jsonError("Too many reports", 429);
    const name = viewer.displayId
      ? ((await prisma.hubDisplay.findUnique({ where: { id: viewer.displayId }, select: { name: true } }))?.name ?? "A screen")
      : "This browser";
    addDoorReport(viewer.householdId, name, parsed.data.text);
    console.warn(`[doorbell] door view failed on ${name}:\n${parsed.data.text}`);
    return jsonOk({});
  }
  const row = await getNest(viewer.householdId);
  const who = viewer.displayId ?? `user:${viewer.householdId}`;
  const body = parsed.data;
  try {
    if (body.action === "start") {
      if (!allowStart(who)) return jsonError("Too many door views started. Waiting a while.", 429);
      return jsonOk(await startDoorStream(row, body.offerSdp));
    }
    if (!allowOther(who)) return jsonError("Too many tries. Waiting a while.", 429);
    if (body.action === "extend") return jsonOk(await extendDoorStream(row, body.mediaSessionId));
    await stopDoorStream(row, body.mediaSessionId);
    return jsonOk({});
  } catch (e) {
    console.warn(`[doorbell] ${body.action} failed:`, e instanceof Error ? e.message : e);
    return jsonError(e instanceof NestError ? e.message : "The doorbell didn't answer", 502);
  }
}

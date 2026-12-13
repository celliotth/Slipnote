import { jsonError, jsonOk } from "@/lib/api";
import { hubViewer } from "@/lib/hub/auth";
import { getScreenSettings } from "@/lib/hub/display-overrides";
import { getNest, pullNestEvents } from "@/lib/hub/nest";

/** The latest doorbell event, for screens to flash on. Screens ask every few seconds. */
export async function GET(req: Request) {
  const viewer = await hubViewer(req);
  if (!viewer) return jsonError("This screen isn't connected", 401);
  const settings = await getScreenSettings(viewer.householdId, viewer.displayId);
  if (!settings.doorbellEnabled) return jsonOk({ event: null });
  const row = await getNest(viewer.householdId);
  // Keeps one long wait open with Google in the background; what it hears is saved for the next ask.
  void pullNestEvents(row);
  const event =
    row.lastEventId && row.lastEventAt ? { id: row.lastEventId, type: row.lastEventType, at: row.lastEventAt.toISOString() } : null;
  return jsonOk({ event, now: new Date().toISOString() });
}

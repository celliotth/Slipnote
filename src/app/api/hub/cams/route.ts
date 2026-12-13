import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { requireApiAuth } from "@/lib/auth/guard";
import { CAM_PRESETS, chosenCam, resolveCamCached } from "@/lib/hub/cams";
import { makeLimiter } from "@/lib/hub/pairing";

const schema = z.object({ cameraId: z.string().max(40), cameraUrl: z.string().max(500) });
const allow = makeLimiter(30, 10 * 60_000);

/** The cam list for the settings page (any family member may look). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  return jsonOk({ cams: CAM_PRESETS.map(({ id, name, group }) => ({ id, name, group })) });
}

/** Test a cam: find its current stream now, so the settings page can show it or say what's wrong. */
export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  if (!allow(auth.session.userId)) return jsonError("Too many tests. Wait a few minutes.", 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Bad request", 400);
  const cam = chosenCam(parsed.data.cameraId, parsed.data.cameraUrl);
  if (!cam) return jsonError("That isn't a YouTube link SlipNote can show (a watch, youtu.be, live or channel link).", 400);
  const r = await resolveCamCached(cam.key, cam.src, { force: true });
  return r.ok ? jsonOk({ embedUrl: r.embedUrl, name: cam.name }) : jsonError(r.error, 404);
}

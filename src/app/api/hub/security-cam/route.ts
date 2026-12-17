import { jsonError } from "@/lib/api";
import { hubViewer } from "@/lib/hub/auth";
import { getScreenSettings } from "@/lib/hub/display-overrides";
import { decryptAtRest } from "@/lib/crypto/secrets";
import { sharedSnapshot } from "@/lib/hub/security-cam";

/**
 * The security camera's latest still picture. Screens ask every 2 seconds; the SlipNote server signs
 * in to the camera, so its username and password never reach a screen. Signed-in people can ask too
 * (the settings page's Test), even before the tile is turned on.
 */
export async function GET(req: Request) {
  const viewer = await hubViewer(req);
  if (!viewer) return jsonError("This screen isn't connected", 401);
  const settings = await getScreenSettings(viewer.householdId, viewer.displayId);
  if (!settings.securityCamUrl) return jsonError("No security camera is set up (TV hub, Live cam and front door).", 404);
  if (viewer.displayId && !settings.securityCamEnabled) return jsonError("The security camera is off on this screen.", 404);
  let password = "";
  try {
    password = settings.securityCamSecretCiphertext ? decryptAtRest(settings.securityCamSecretCiphertext) : "";
  } catch {
    return jsonError("The saved camera password can't be read. Type it again in the TV hub settings.", 500);
  }
  const shot = await sharedSnapshot(viewer.householdId, { url: settings.securityCamUrl, user: settings.securityCamUser, password });
  if (!shot.ok) return jsonError(shot.error, 502);
  return new Response(new Uint8Array(shot.body), {
    headers: {
      "Content-Type": shot.type,
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { requireAdminApi } from "@/lib/auth/admin";
import { encryptAtRest } from "@/lib/crypto/secrets";
import { DateTime } from "luxon";
import { fetchSchoolMenu, mealViewerSchool } from "@/lib/hub/school-menu";
import { readOverrides } from "@/lib/hub/display-overrides";
import { getHubSettings, hubSettingsPatch } from "@/lib/hub/settings";
import { listHubPhotos } from "@/lib/hub/photos";
import { driveFolderId, driveResourceKey, listDriveFolderImages } from "@/lib/hub/drive-folder";
import { camPreset, parseYouTubeLink } from "@/lib/hub/cams";
import { getNest, withNestCleanup } from "@/lib/hub/nest";
import { isBlockedCamAddress, parseSnapshotInput } from "@/lib/hub/security-cam";

/** Settings for the page. The Wi-Fi and camera passwords never leave the server; the page only learns they're set. */
function shape(s: Awaited<ReturnType<typeof getHubSettings>>) {
  const { householdId: _h, updatedAt: _u, wifiSecretCiphertext, securityCamSecretCiphertext, ...rest } = s;
  void _h;
  void _u;
  return { ...rest, wifiPasswordSet: wifiSecretCiphertext !== "", securityCamPasswordSet: securityCamSecretCiphertext !== "" };
}

/** TV hub settings plus what the settings page needs to explain them. */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const householdId = auth.session!.householdId;
  const [settings, household, displays] = await Promise.all([
    getHubSettings(householdId),
    prisma.household.findUniqueOrThrow({ where: { id: householdId }, select: { weatherLat: true, weatherPlace: true } }),
    prisma.hubDisplay.findMany({
      where: { householdId },
      orderBy: [{ isMain: "desc" }, { createdAt: "asc" }],
      select: { id: true, name: true, lastSeenAt: true, createdAt: true, overrides: true, isMain: true, screenW: true, screenH: true },
    }),
  ]);
  const photos = await listHubPhotos(householdId, settings.driveFolderUrl);
  return jsonOk({
    settings: shape(settings),
    weatherPlace: household.weatherLat != null ? (household.weatherPlace ?? "Set") : null,
    displays: displays.map((d) => ({ ...d, overrides: readOverrides(d.overrides) })),
    photos: { driveCount: photos.driveCount, uploadCount: photos.uploadCount, driveError: photos.driveError },
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = hubSettingsPatch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Those settings don't look right", 400);
  const data = parsed.data;
  if (data.schoolMenuUrl && !mealViewerSchool(data.schoolMenuUrl)) {
    return jsonError("That doesn't look like a MealViewer school link (schools.mealviewer.com/school/…).", 400);
  }
  if (data.cameraId && data.cameraId !== "custom" && !camPreset(data.cameraId)) return jsonError("Pick a cam from the list", 400);
  if (data.cameraUrl && !parseYouTubeLink(data.cameraUrl)) {
    return jsonError("That isn't a YouTube link SlipNote can show (a watch, youtu.be, live or channel link).", 400);
  }
  if (data.cameraId === "custom" || (data.cameraUrl !== undefined && !data.cameraUrl)) {
    // "My own link" needs a link that works, whether sent now or saved before.
    const current = await getHubSettings(auth.session.householdId);
    if ((data.cameraId ?? current.cameraId) === "custom" && !parseYouTubeLink(data.cameraUrl ?? current.cameraUrl)) {
      return jsonError("Paste a YouTube link for your own cam first.", 400);
    }
  }
  // Security camera: a login pasted inside the address moves to the username and password.
  let camLogin: { user: string; password: string } | null = null;
  if (data.securityCamUrl) {
    const src = parseSnapshotInput(data.securityCamUrl);
    if (!src) return jsonError("That doesn't look like a camera address (http://…, rtsp://… or the camera's IP address).", 400);
    const host = new URL(src.url).hostname;
    if (isBlockedCamAddress(host) || /(^|\.)localhost$/i.test(host)) {
      return jsonError("That address can't be a camera. Use the camera's own IP address on your network.", 400);
    }
    data.securityCamUrl = src.url;
    if (src.user || src.password) camLogin = { user: src.user, password: src.password };
  }
  if (data.securityCamEnabled) {
    const current = await getHubSettings(auth.session.householdId);
    if (!(data.securityCamUrl ?? current.securityCamUrl)) return jsonError("Add the camera's address first.", 400);
  }
  if (data.driveFolderUrl !== undefined && data.driveFolderUrl.trim()) {
    if (!driveFolderId(data.driveFolderUrl)) return jsonError("That doesn't look like a Google Drive folder link.", 400);
  }
  await getHubSettings(auth.session.householdId);
  const { wifiPassword, securityCamPassword: camPasswordSent, ...rest } = data;
  const securityCamUser = camLogin?.user || rest.securityCamUser;
  const securityCamPassword = camLogin?.password || camPasswordSent;
  const householdId = auth.session.householdId;
  const save = () =>
    prisma.hubSettings.update({
      where: { householdId: auth.session.householdId },
      data: {
        ...rest,
        ...(data.driveFolderUrl !== undefined ? { driveFolderUrl: data.driveFolderUrl.trim() } : {}),
        ...(wifiPassword !== undefined ? { wifiSecretCiphertext: wifiPassword ? encryptAtRest(wifiPassword) : "" } : {}),
        ...(securityCamUser !== undefined ? { securityCamUser: securityCamUser.trim() } : {}),
        ...(securityCamPassword !== undefined
          ? { securityCamSecretCiphertext: securityCamPassword ? encryptAtRest(securityCamPassword) : "" }
          : {}),
        // Clearing the address turns the tile off.
        ...(data.securityCamUrl === "" ? { securityCamEnabled: false } : {}),
      },
    });
  // Turning the doorbell on checks the connection and saves in the same per-household queue as
  // disconnect, so a disconnect can't land between the check and the save and leave it on.
  const settings = data.doorbellEnabled
    ? await withNestCleanup(householdId, async () => ((await getNest(householdId)).deviceName ? save() : null))
    : await save();
  if (!settings) return jsonError("Connect the doorbell first (TV hub, Front door).", 400);
  let driveCheck: { count: number; error: string | null } | null = null;
  const folderId = driveFolderId(settings.driveFolderUrl);
  if (data.driveFolderUrl !== undefined && folderId) {
    const { files, error } = await listDriveFolderImages(folderId, { force: true, resourceKey: driveResourceKey(settings.driveFolderUrl) });
    driveCheck = { count: files.length, error };
  }
  // A new school link: try it now, so the page can say whether it worked.
  let schoolCheck: { days: number; error: string | null } | null = null;
  const school = mealViewerSchool(settings.schoolMenuUrl);
  const meals = settings.schoolMeals.split(",").filter(Boolean);
  if ((data.schoolMenuUrl !== undefined || data.schoolMeals !== undefined) && school && meals.length) {
    const tz = (await prisma.household.findUniqueOrThrow({ where: { id: auth.session.householdId }, select: { timeZone: true } })).timeZone;
    const today = DateTime.now().setZone(tz).startOf("day");
    const { menu, error } = await fetchSchoolMenu(
      school,
      today.toISODate()!,
      today.plus({ days: 13 }).toISODate()!,
      meals,
      { force: true },
    );
    schoolCheck = { days: menu.size, error };
  }
  return jsonOk({ settings: shape(settings), driveCheck, schoolCheck });
}

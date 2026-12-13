import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { requireAdminApi } from "@/lib/auth/admin";
import { getHubSettings, hubSettingsPatch } from "@/lib/hub/settings";
import { listHubPhotos } from "@/lib/hub/photos";
import { driveFolderId, listDriveFolderImages } from "@/lib/hub/drive-folder";

function shape(s: Awaited<ReturnType<typeof getHubSettings>>) {
  const { householdId: _h, updatedAt: _u, ...rest } = s;
  void _h;
  void _u;
  return rest;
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
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, lastSeenAt: true, createdAt: true },
    }),
  ]);
  const photos = await listHubPhotos(householdId, settings.driveFolderUrl);
  return jsonOk({
    settings: shape(settings),
    weatherPlace: household.weatherLat != null ? (household.weatherPlace ?? "Set") : null,
    displays,
    photos: { driveCount: photos.driveCount, uploadCount: photos.uploadCount, driveError: photos.driveError },
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = hubSettingsPatch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Those settings don't look right", 400);
  const data = parsed.data;
  if (data.driveFolderUrl !== undefined && data.driveFolderUrl.trim()) {
    if (!driveFolderId(data.driveFolderUrl)) return jsonError("That doesn't look like a Google Drive folder link.", 400);
  }
  await getHubSettings(auth.session.householdId);
  const settings = await prisma.hubSettings.update({
    where: { householdId: auth.session.householdId },
    data: { ...data, ...(data.driveFolderUrl !== undefined ? { driveFolderUrl: data.driveFolderUrl.trim() } : {}) },
  });
  let driveCheck: { count: number; error: string | null } | null = null;
  const folderId = driveFolderId(settings.driveFolderUrl);
  if (data.driveFolderUrl !== undefined && folderId) {
    const { files, error } = await listDriveFolderImages(folderId, { force: true });
    driveCheck = { count: files.length, error };
  }
  return jsonOk({ settings: shape(settings), driveCheck });
}

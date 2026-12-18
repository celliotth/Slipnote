import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { driveFolderId, driveResourceKey, fetchDriveImage, isDriveFileId, listDriveFolderImages } from "./drive-folder";

/** Where hub photos and their resized copies live. */
export function hubDir(): string {
  return process.env.SLIPNOTE_HUB_DIR || "/data/hub";
}
const uploadsDir = () => path.join(hubDir(), "photos");
const cacheDir = () => path.join(hubDir(), "cache");

/** Photos are sized for a 1080p screen: small enough for an older Raspberry Pi to fade smoothly. */
const MAX_EDGE = 1920;

export async function resizeForHub(input: Buffer): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(input, { failOn: "none" })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}

/** The file isn't a picture SlipNote can open (as opposed to the disk being full or read-only). */
export class UnreadablePhotoError extends Error {}

export async function saveUploadedHubPhoto(householdId: string, input: Buffer, uploadedBy: string | null) {
  const { jpeg, width, height } = await resizeForHub(input).catch((e: unknown) => {
    throw new UnreadablePhotoError(e instanceof Error ? e.message : "unreadable");
  });
  await fs.mkdir(uploadsDir(), { recursive: true });
  const row = await prisma.hubPhoto.create({
    data: { householdId, fileName: "pending", width, height, uploadedBy },
  });
  const fileName = `${row.id}.jpg`;
  try {
    await fs.writeFile(path.join(uploadsDir(), fileName), jpeg);
    return await prisma.hubPhoto.update({ where: { id: row.id }, data: { fileName } });
  } catch (e) {
    // Don't leave a row behind that points at no file.
    await prisma.hubPhoto.delete({ where: { id: row.id } }).catch(() => undefined);
    await fs.rm(path.join(uploadsDir(), fileName), { force: true });
    throw e;
  }
}

/** Remove an uploaded photo. Pass onlyUploadedBy so a non-admin can remove only their own. */
export async function deleteUploadedHubPhoto(householdId: string, id: string, onlyUploadedBy?: string): Promise<boolean> {
  const row = await prisma.hubPhoto.findFirst({
    where: { id, householdId, ...(onlyUploadedBy ? { uploadedBy: onlyUploadedBy } : {}) },
  });
  if (!row) return false;
  // File first: if removing it fails, the row stays and the remove can be tried again.
  if (row.fileName !== "pending") await fs.rm(path.join(uploadsDir(), path.basename(row.fileName)), { force: true });
  await prisma.hubPhoto.deleteMany({ where: { id } });
  return true;
}

export interface HubPhotoRef {
  /** "u_<id>" for an upload, "d_<driveFileId>" for a Drive photo. */
  id: string;
  name: string;
}

/** Every photo for the slideshow: uploads first, then the Drive folder. */
export async function listHubPhotos(
  householdId: string,
  driveFolderUrl: string,
): Promise<{ photos: HubPhotoRef[]; driveError: string | null; driveCount: number; uploadCount: number }> {
  const uploads = await prisma.hubPhoto.findMany({
    where: { householdId, NOT: { fileName: "pending" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  const photos: HubPhotoRef[] = uploads.map((u) => ({ id: `u_${u.id}`, name: u.createdAt.toISOString().slice(0, 10) }));
  let driveError: string | null = null;
  let driveCount = 0;
  const folderId = driveFolderId(driveFolderUrl);
  if (driveFolderUrl.trim() && !folderId) driveError = "That doesn't look like a Google Drive folder link.";
  if (folderId) {
    const { files, error } = await listDriveFolderImages(folderId, { resourceKey: driveResourceKey(driveFolderUrl) });
    driveError = error;
    driveCount = files.length;
    photos.push(...files.map((f) => ({ id: `d_${f.id}`, name: f.name })));
  }
  return { photos, driveError, driveCount, uploadCount: uploads.length };
}

/** Google Drive couldn't be asked whether the photo is in the folder (not the same as "not there"). */
export class DriveUnavailableError extends Error {}

/** A photo as a JPEG ready for the screen. Drive photos are downloaded once and kept. */
export async function hubPhotoJpeg(householdId: string, ref: string): Promise<Buffer | null> {
  if (ref.startsWith("u_")) {
    const row = await prisma.hubPhoto.findFirst({ where: { id: ref.slice(2), householdId } });
    if (!row) return null;
    return fs.readFile(path.join(uploadsDir(), path.basename(row.fileName))).catch(() => null);
  }
  if (ref.startsWith("d_")) {
    const fileId = ref.slice(2);
    if (!isDriveFileId(fileId)) return null;
    // Only serve photos that are in this household's folder, so the route can't fetch arbitrary files.
    const settings = await prisma.hubSettings.findUnique({ where: { householdId }, select: { driveFolderUrl: true } });
    const folderId = driveFolderId(settings?.driveFolderUrl ?? "");
    if (!folderId) return null;
    const { files, failed, error } = await listDriveFolderImages(folderId, { resourceKey: driveResourceKey(settings?.driveFolderUrl ?? "") });
    if (!files.some((f) => f.id === fileId)) {
      if (failed && !files.length) throw new DriveUnavailableError(error ?? "Could not read the Google Drive folder");
      return null;
    }
    const cached = path.join(cacheDir(), `d_${fileId}.jpg`);
    const hit = await fs.readFile(cached).catch(() => null);
    if (hit) return hit;
    // One download per photo at a time; write to a temp file and rename, so a request that
    // arrives mid-write never reads (and caches) half a JPEG.
    let pending = driveDownloads.get(fileId);
    if (!pending) {
      pending = (async () => {
        const { jpeg } = await resizeForHub(await fetchDriveImage(fileId));
        await fs.mkdir(cacheDir(), { recursive: true });
        const tmp = `${cached}.${process.pid}.${Date.now()}.tmp`;
        try {
          await fs.writeFile(tmp, jpeg);
          await fs.rename(tmp, cached);
        } catch (e) {
          await fs.rm(tmp, { force: true }).catch(() => undefined);
          throw e;
        }
        return jpeg;
      })().finally(() => driveDownloads.delete(fileId));
      driveDownloads.set(fileId, pending);
    }
    return pending;
  }
  return null;
}

const driveDownloads = new Map<string, Promise<Buffer>>();

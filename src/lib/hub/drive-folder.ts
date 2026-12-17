import { readCapped } from "@/lib/net/read-capped";

/**
 * Photos from a Google Drive folder shared as "anyone with the link can view".
 * No Google sign-in is needed. With SLIPNOTE_GOOGLE_API_KEY set, the Drive API is used to list the
 * folder (more reliable for big folders); otherwise the folder's public embed page is read.
 */

const ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const IMAGE_NAME = /\.(jpe?g|png|webp|gif|heic|heif|bmp|tiff?)$/i;

/** The folder id from a Drive folder link (or a bare id). */
export function driveFolderId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (ID_RE.test(s)) return s;
  try {
    const url = new URL(s);
    if (!/(^|\.)google\.com$/.test(url.hostname)) return null;
    const m = /\/folders\/([A-Za-z0-9_-]+)/.exec(url.pathname);
    const id = m?.[1] ?? url.searchParams.get("id");
    return id && ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** The resource key some older shared links carry (Google needs it for those folders). */
export function driveResourceKey(input: string): string | undefined {
  try {
    const key = new URL(input.trim()).searchParams.get("resourcekey");
    return key && /^[A-Za-z0-9_-]{1,200}$/.test(key) ? key : undefined;
  } catch {
    return undefined;
  }
}

const NOT_PUBLIC = 'Google won\'t show that folder to SlipNote. In Google Drive: the folder, Share, General access, change "Restricted" to "Anyone with the link" (Viewer), then Save and check again.';

export function isDriveFileId(id: string): boolean {
  return ID_RE.test(id);
}

/** Google said plainly that the folder isn't there or isn't shared: stop showing its photos. */
class DriveAccessError extends Error {}

export interface DriveImage {
  id: string;
  name: string;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

/** Read the image files listed on a folder's public embed page. Exported for tests. */
export function parseEmbeddedFolderView(html: string): DriveImage[] {
  const out: DriveImage[] = [];
  const seen = new Set<string>();
  const chunks = html.split(/<div class="flip-entry"/).slice(1);
  for (const chunk of chunks) {
    const id = /id="entry-([A-Za-z0-9_-]+)"/.exec(chunk)?.[1];
    if (!id || seen.has(id)) continue;
    // Sub-folders link to /folders/; only files are photos.
    if (/\/drive\/folders\/|\/folderview\?/.test(chunk)) continue;
    const name = decode(/<div class="flip-entry-title">([^<]*)<\/div>/.exec(chunk)?.[1] ?? "");
    if (!IMAGE_NAME.test(name)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

async function listWithApiKey(folderId: string, key: string, resourceKey?: string): Promise<DriveImage[]> {
  const out: DriveImage[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("q", `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`);
    url.searchParams.set("fields", "nextPageToken, files(id, name)");
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("key", key);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      // Older shared links need their resource key sent along, or Google says the folder isn't there.
      headers: resourceKey ? { "X-Goog-Drive-Resource-Keys": `${folderId}/${resourceKey}` } : undefined,
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } };
      const message = data.error?.message ?? `Google Drive answered ${res.status}`;
      if (res.status === 404) throw new DriveAccessError("Google Drive can't find that folder. Check the link, and that it is shared as \"Anyone with the link\".");
      // A 403 is also how Google says "too many requests today": that passes, sharing has nothing to do with it.
      const reasons = (data.error?.errors ?? []).map((x) => x?.reason ?? "").join(" ");
      if (/rateLimitExceeded|dailyLimitExceeded|quotaExceeded/i.test(reasons)) throw new Error("Google Drive is busy (too many requests). Trying again soon.");
      if (res.status === 401 || res.status === 403) throw new DriveAccessError(NOT_PUBLIC);
      throw new Error(message);
    }
    // A broken answer is a Google problem, not an empty folder: let it fail so the last good list is kept.
    const data = (await res.json()) as { files?: DriveImage[]; nextPageToken?: string };
    if (!data || typeof data !== "object" || (data.files !== undefined && !Array.isArray(data.files))) {
      throw new Error("Google Drive sent an answer SlipNote couldn't read");
    }
    out.push(...(data.files ?? []).filter((f) => f && typeof f.id === "string" && isDriveFileId(f.id)));
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

async function listFromEmbedPage(folderId: string, resourceKey?: string): Promise<DriveImage[]> {
  const rk = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : "";
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}${rk}`, {
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0 (Slipnote TV hub)" },
  });
  if (!res.ok) {
    const Err = res.status === 404 || res.status === 401 || res.status === 403 ? DriveAccessError : Error;
    throw new Err(
      res.status === 404
        ? "Google Drive can't find that folder. Check the link, and that it is shared as \"Anyone with the link\"."
        : res.status === 401 || res.status === 403
          ? NOT_PUBLIC
          : `Google Drive answered ${res.status}`,
    );
  }
  const html = await res.text();
  if (/accounts\.google\.com\/(ServiceLogin|signin)/.test(html) && !html.includes("flip-entry")) {
    throw new DriveAccessError(NOT_PUBLIC);
  }
  return parseEmbeddedFolderView(html);
}

interface Listing {
  at: number;
  files: DriveImage[];
  error: string | null;
  /** When Google last really listed these files. A list kept through errors is only trusted this long. */
  listedAt: number;
  /** Google said the folder is gone or not shared (not a passing problem). */
  denied?: boolean;
}
const cache = new Map<string, Listing>();
const LIST_CACHE_MS = 15 * 60_000;
/** Through a Google outage the last good list keeps the slideshow going, but not forever. */
const STALE_LIST_MS = 24 * 60 * 60_000;

/**
 * The folder's photos, cached for 15 minutes. Never throws: errors come back as text.
 * `failed` is true when this answer is not a fresh list from Google (so a missing photo can't be
 * told apart from a Drive problem).
 */
export async function listDriveFolderImages(
  folderId: string,
  opts: { force?: boolean; resourceKey?: string } = {},
): Promise<{ files: DriveImage[]; error: string | null; failed?: boolean }> {
  // A list read with one resource key never answers for another key (or for no key).
  const cacheKey = `${folderId}\n${opts.resourceKey ?? ""}`;
  const hit = cache.get(cacheKey);
  if (hit && !opts.force && Date.now() - hit.at < LIST_CACHE_MS) return { files: hit.files, error: hit.error, failed: hit.listedAt < hit.at };
  try {
    const key = process.env.SLIPNOTE_GOOGLE_API_KEY?.trim();
    const files = key ? await listWithApiKey(folderId, key, opts.resourceKey) : await listFromEmbedPage(folderId, opts.resourceKey);
    const now = Date.now();
    const value: Listing = { at: now, files, error: files.length ? null : "No photos found in that folder yet.", listedAt: now };
    // Two refreshes can finish out of order. This list is written if nothing landed since it started,
    // or if what landed was only a passing failure; a newer list or a "not shared" answer stays.
    const current = cache.get(cacheKey);
    if (current === hit || (current && current.listedAt < current.at && !current.denied)) cache.set(cacheKey, value);
    return { files: value.files, error: value.error };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Could not read the Google Drive folder";
    const now = Date.now();
    // Google said the folder is gone or no longer shared: stop showing (and serving) its photos.
    // Anything else is a blip: keep the last good list for a while so the slideshow doesn't empty.
    const keep = !(e instanceof DriveAccessError) && hit && now - hit.listedAt < STALE_LIST_MS;
    const value: Listing = { at: now, files: keep ? hit.files : [], error, listedAt: keep ? hit.listedAt : 0, denied: e instanceof DriveAccessError };
    // A newer list may have landed while this one failed; never write an older one over it.
    if (cache.get(cacheKey) === hit) cache.set(cacheKey, value);
    const current = cache.get(cacheKey)!;
    if (current !== value) return { files: current.files, error: current.error, failed: current.listedAt < current.at };
    return { files: value.files, error, failed: true };
  }
}

const MAX_PHOTO_BYTES = 40 * 1024 * 1024;

/** Download one Drive photo, already sized by Google where possible. */
export async function fetchDriveImage(fileId: string): Promise<Buffer> {
  if (!isDriveFileId(fileId)) throw new Error("Bad photo id");
  const tries = [
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w1920-h1920`,
    `https://drive.usercontent.google.com/download?id=${fileId}&export=view`,
  ];
  let last = "Could not download the photo";
  for (const url of tries) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: "follow", cache: "no-store" });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.startsWith("image/")) {
        const buf = await readCapped(res, MAX_PHOTO_BYTES);
        if (buf && buf.length > 0) return buf;
        last = buf ? "Google Drive sent an empty photo" : "That photo is too big (over 40 MB)";
        continue;
      }
      await res.body?.cancel().catch(() => undefined);
      last = `Google Drive answered ${res.status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : last;
    }
  }
  throw new Error(last);
}

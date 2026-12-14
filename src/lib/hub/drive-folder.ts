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

async function listWithApiKey(folderId: string, key: string): Promise<DriveImage[]> {
  const out: DriveImage[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("q", `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`);
    url.searchParams.set("fields", "nextPageToken, files(id, name)");
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("key", key);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as {
      files?: DriveImage[];
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(data.error?.message ?? `Google Drive answered ${res.status}`);
    out.push(...(data.files ?? []).filter((f) => isDriveFileId(f.id)));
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
    throw new Error(
      res.status === 404
        ? "Google Drive can't find that folder. Check the link, and that it is shared as \"Anyone with the link\"."
        : res.status === 401 || res.status === 403
          ? NOT_PUBLIC
          : `Google Drive answered ${res.status}`,
    );
  }
  const html = await res.text();
  if (/accounts\.google\.com\/(ServiceLogin|signin)/.test(html) && !html.includes("flip-entry")) {
    throw new Error(NOT_PUBLIC);
  }
  return parseEmbeddedFolderView(html);
}

const cache = new Map<string, { at: number; files: DriveImage[]; error: string | null }>();
const LIST_CACHE_MS = 15 * 60_000;

/** The folder's photos, cached for 15 minutes. Never throws: errors come back as text. */
export async function listDriveFolderImages(
  folderId: string,
  opts: { force?: boolean; resourceKey?: string } = {},
): Promise<{ files: DriveImage[]; error: string | null }> {
  const hit = cache.get(folderId);
  if (hit && !opts.force && Date.now() - hit.at < LIST_CACHE_MS) return hit;
  try {
    const key = process.env.SLIPNOTE_GOOGLE_API_KEY?.trim();
    const files = key ? await listWithApiKey(folderId, key) : await listFromEmbedPage(folderId, opts.resourceKey);
    const value = { at: Date.now(), files, error: files.length ? null : "No photos found in that folder yet." };
    cache.set(folderId, value);
    return value;
  } catch (e) {
    const error = e instanceof Error ? e.message : "Could not read the Google Drive folder";
    // Keep the last good list so a blip doesn't empty the slideshow.
    const value = { at: Date.now(), files: hit?.files ?? [], error };
    cache.set(folderId, value);
    return value;
  }
}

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
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length < 40 * 1024 * 1024) return buf;
      }
      last = `Google Drive answered ${res.status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : last;
    }
  }
  throw new Error(last);
}

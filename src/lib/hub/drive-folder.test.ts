import { afterEach, describe, expect, it, vi } from "vitest";
import { driveFolderId, driveResourceKey, parseEmbeddedFolderView } from "./drive-folder";

describe("Google Drive folder", () => {
  it("finds the folder id in the usual links", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
    expect(driveFolderId(`https://drive.google.com/drive/folders/${id}?usp=sharing`)).toBe(id);
    expect(driveFolderId(`https://drive.google.com/drive/u/0/folders/${id}`)).toBe(id);
    expect(driveFolderId(`https://drive.google.com/open?id=${id}`)).toBe(id);
    expect(driveFolderId(id)).toBe(id);
    expect(driveFolderId("https://evil.example.com/folders/abcdefghijkl")).toBeNull();
    expect(driveFolderId("")).toBeNull();
    expect(driveFolderId(`https://drive.google.com/drive/folders/${id}?usp=drive_link`)).toBe(id);
  });

  it("keeps the resource key some shared links carry", () => {
    expect(driveResourceKey("https://drive.google.com/drive/folders/abcdefghijkl?resourcekey=0-AbC_d&usp=sharing")).toBe("0-AbC_d");
    expect(driveResourceKey("https://drive.google.com/drive/folders/abcdefghijkl?usp=drive_link")).toBeUndefined();
    expect(driveResourceKey("abcdefghijkl")).toBeUndefined();
  });

  it("reads photos from the public embed page and skips folders and other files", () => {
    const entry = (id: string, name: string, href = `https://drive.google.com/file/d/${id}/view?usp=drive_web`) =>
      `<div class="flip-entry" id="entry-${id}" tabindex="0" role="link"><div class="flip-entry-info"><a href="${href}" target="_blank"><div class="flip-entry-thumb"><img src="x"></div><div class="flip-entry-visual"><div class="flip-entry-title">${name}</div></div></a></div></div>`;
    const html = `<html><body><div class="flip-entries">${[
      entry("1photoAAAAAAAAAAAAAAAA", "Beach &amp; sun.JPG"),
      entry("1folderBBBBBBBBBBBBBBB", "Older.jpg", "https://drive.google.com/drive/folders/1folderBBBBBBBBBBBBBBB"),
      entry("1docCCCCCCCCCCCCCCCCCC", "Notes.pdf"),
      entry("1photoDDDDDDDDDDDDDDDD", "IMG_0042.heic"),
    ].join("")}</div></body></html>`;
    expect(parseEmbeddedFolderView(html)).toEqual([
      { id: "1photoAAAAAAAAAAAAAAAA", name: "Beach & sun.JPG" },
      { id: "1photoDDDDDDDDDDDDDDDD", name: "IMG_0042.heic" },
    ]);
  });
});

describe("listDriveFolderImages (Drive API key)", () => {
  const folder = "1FolderForListTests00000";
  const ok = (ids: string[]) =>
    new Response(JSON.stringify({ files: ids.map((id) => ({ id, name: `${id}.jpg` })) }), { status: 200, headers: { "Content-Type": "application/json" } });
  const fail = (status: number, reason = "") =>
    new Response(JSON.stringify({ error: { message: "no", errors: reason ? [{ reason }] : [] } }), { status, headers: { "Content-Type": "application/json" } });

  async function setup(answers: Response[]) {
    vi.resetModules();
    vi.stubEnv("SLIPNOTE_GOOGLE_API_KEY", "test-key");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: URL | string, init?: RequestInit) => {
      calls.push(`${String(url)} ${JSON.stringify(init?.headers ?? {})}`);
      return answers.shift() ?? fail(500);
    });
    const mod = await import("./drive-folder");
    return { list: mod.listDriveFolderImages, calls };
  }
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps the last good list through a Google blip or a quota 403", async () => {
    const { list } = await setup([ok(["1photoAAAAAAAAAAAAAAAA"]), fail(500), fail(403, "userRateLimitExceeded")]);
    expect((await list(folder)).files).toHaveLength(1);
    const blip = await list(folder, { force: true });
    expect(blip.files).toHaveLength(1);
    expect(blip.failed).toBe(true);
    const quota = await list(folder, { force: true });
    expect(quota.files).toHaveLength(1);
    expect(quota.error).toMatch(/busy/);
  });

  it("empties the list when Google says the folder isn't shared", async () => {
    const { list } = await setup([ok(["1photoAAAAAAAAAAAAAAAA"]), fail(403)]);
    await list(folder);
    const r = await list(folder, { force: true });
    expect(r.files).toEqual([]);
    expect(r.error).toMatch(/Anyone with the link/);
  });

  it("caches each resource key separately and sends it to Google", async () => {
    const { list, calls } = await setup([ok(["1photoAAAAAAAAAAAAAAAA"]), ok(["1photoBBBBBBBBBBBBBBBB", "1photoCCCCCCCCCCCCCCCC"])]);
    expect((await list(folder)).files).toHaveLength(1);
    expect((await list(folder, { resourceKey: "0-key" })).files).toHaveLength(2);
    expect(calls[1]).toContain(`${folder}/0-key`);
  });

  it("lets a slow good list replace a quick failure that finished first", async () => {
    vi.resetModules();
    vi.stubEnv("SLIPNOTE_GOOGLE_API_KEY", "test-key");
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    let n = 0;
    vi.stubGlobal("fetch", async () => {
      if (n++ === 0) {
        await slow;
        return ok(["1photoAAAAAAAAAAAAAAAA"]);
      }
      return fail(500);
    });
    const { listDriveFolderImages: list } = await import("./drive-folder");
    const first = list(folder);
    const second = await list(folder, { force: true });
    expect(second.files).toEqual([]);
    release();
    expect((await first).files).toHaveLength(1);
    // The good list is the one kept for the next 15 minutes.
    const next = await list(folder);
    expect(next.files).toHaveLength(1);
    expect(next.failed).toBe(false);
  });
});

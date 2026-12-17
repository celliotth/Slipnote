import { describe, expect, it } from "vitest";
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

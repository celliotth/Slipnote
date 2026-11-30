import { describe, expect, it } from "vitest";
import { canReadList, canReadNote } from "./visibility";

describe("visibility access", () => {
  const ownerId = "user-owner";
  const partnerId = "user-partner";

  it("partner cannot read owner's private note", () => {
    const note = { visibility: "PRIVATE" as const, authorId: ownerId };
    expect(canReadNote(note, partnerId)).toBe(false);
    expect(canReadNote(note, ownerId)).toBe(true);
  });

  it("both users can read shared notes", () => {
    const note = { visibility: "SHARED" as const, authorId: ownerId };
    expect(canReadNote(note, partnerId)).toBe(true);
    expect(canReadNote(note, ownerId)).toBe(true);
  });

  it("partner cannot read private list owned by owner", () => {
    const list = { visibility: "PRIVATE" as const, ownerUserId: ownerId };
    expect(canReadList(list, partnerId)).toBe(false);
    expect(canReadList(list, ownerId)).toBe(true);
  });
});
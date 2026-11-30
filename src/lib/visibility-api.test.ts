import { describe, expect, it } from "vitest";
import { canReadNote } from "./visibility";

/** Documents server-side print/search rules (enforced in API routes). */
describe("visibility API rules", () => {
  const owner = "owner-id";
  const partner = "partner-id";
  const privateNote = { visibility: "PRIVATE" as const, authorId: owner };

  it("blocks partner from reprint/search path (404/403)", () => {
    expect(canReadNote(privateNote, partner)).toBe(false);
  });

  it("allows owner reprint of own private note", () => {
    expect(canReadNote(privateNote, owner)).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
import { statusFromLegacyDone } from "./status";

describe("status migration mapping", () => {
  it("maps done=true to DONE", () => {
    expect(statusFromLegacyDone(true)).toBe("DONE");
  });

  it("maps done=false to TODO", () => {
    expect(statusFromLegacyDone(false)).toBe("TODO");
  });
});
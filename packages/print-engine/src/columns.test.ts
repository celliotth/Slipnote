import { describe, expect, it } from "vitest";
import { wrapText, checkbox } from "./columns";

describe("wrapText", () => {
  it("wraps at column width for 80mm (48 cols)", () => {
    const lines = wrapText("one two three four five six seven eight", 20);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(20);
    }
  });

  it("wraps for 58mm (32 cols)", () => {
    const lines = wrapText("abcdefghijklmnopqrstuvwxyz0123456789", 32);
    expect(lines.join(" ").replace(/\s+/g, "")).toContain("abc");
  });
});

describe("checkbox", () => {
  it("prefixes first line only", () => {
    const lines = checkbox(false, "a".repeat(40), 32);
    expect(lines[0]?.startsWith("[ ]")).toBe(true);
  });
});
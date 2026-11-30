import { describe, expect, it } from "vitest";
import { wrapTextGraphemes } from "./grapheme-wrap";

describe("wrapTextGraphemes", () => {
  it("does not split emoji graphemes across lines", () => {
    const lines = wrapTextGraphemes("hello 💛 world", 8);
    const joined = lines.join("|");
    expect(joined).toContain("💛");
    expect(joined).not.toMatch(/\n💛/);
    for (const line of lines) {
      expect(line.includes("�")).toBe(false);
    }
  });

  it("wraps long messages within column width", () => {
    const lines = wrapTextGraphemes("abcdefghij", 4);
    expect(lines.every((l) => l.length <= 4)).toBe(true);
  });
});
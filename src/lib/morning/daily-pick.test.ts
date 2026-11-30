import { describe, expect, it } from "vitest";
import { pickDailyQuote, pickDailyVerse } from "./daily-pick";

describe("morning slip picks", () => {
  it("picks stable quote for a date", () => {
    const d = new Date("2026-01-15T12:00:00Z");
    expect(pickDailyQuote(d)).toBeTruthy();
    expect(pickDailyQuote(d)).toBe(pickDailyQuote(d));
  });

  it("picks verse from bundle", () => {
    const d = new Date("2026-06-01T12:00:00Z");
    const v = pickDailyVerse(d, "WEB");
    expect(v.ref).toMatch(/:/);
    expect(v.text.length).toBeGreaterThan(10);
  });
});
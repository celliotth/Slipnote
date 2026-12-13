import { describe, expect, it } from "vitest";
import {
  calendarColor,
  inPhotoBreak,
  isQuietTime,
  nightClockPosition,
  parseHm,
  pixelShiftOffset,
  sidesSwapped,
} from "./screen-care";

describe("screen care", () => {
  it("parses times", () => {
    expect(parseHm("05:30")).toBe(330);
    expect(parseHm("24:00")).toBeNull();
    expect(parseHm("nope")).toBeNull();
  });

  it("quiet hours that cross midnight", () => {
    expect(isQuietTime(parseHm("23:30")!, "23:00", "05:30")).toBe(true);
    expect(isQuietTime(parseHm("03:00")!, "23:00", "05:30")).toBe(true);
    expect(isQuietTime(parseHm("05:30")!, "23:00", "05:30")).toBe(false);
    expect(isQuietTime(parseHm("12:00")!, "23:00", "05:30")).toBe(false);
  });

  it("quiet hours inside one day, and none when start equals end", () => {
    expect(isQuietTime(parseHm("01:00")!, "00:00", "05:30")).toBe(true);
    expect(isQuietTime(parseHm("06:00")!, "00:00", "05:30")).toBe(false);
    expect(isQuietTime(parseHm("01:00")!, "00:00", "00:00")).toBe(false);
  });

  it("pixel shift stays small and keeps moving", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const o = pixelShiftOffset(i * 3 * 60_000, 6);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(6);
      seen.add(`${o.x},${o.y}`);
      const next = pixelShiftOffset((i + 1) * 3 * 60_000, 6);
      expect(`${next.x},${next.y}`).not.toBe(`${o.x},${o.y}`);
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it("swaps sides every N hours", () => {
    expect(sidesSwapped(0, 3)).toBe(false);
    expect(sidesSwapped(3 * 3_600_000, 3)).toBe(true);
    expect(sidesSwapped(6 * 3_600_000, 3)).toBe(false);
    expect(sidesSwapped(5 * 3_600_000, 0)).toBe(false);
  });

  it("photo break at the top of the hour", () => {
    expect(inPhotoBreak(0, 3)).toBe(true);
    expect(inPhotoBreak(2, 3)).toBe(true);
    expect(inPhotoBreak(3, 3)).toBe(false);
    expect(inPhotoBreak(0, 0)).toBe(false);
  });

  it("night clock stays on screen", () => {
    for (let i = 0; i < 200; i++) {
      const p = nightClockPosition(i * 60_000);
      expect(p.left).toBeGreaterThanOrEqual(10);
      expect(p.left).toBeLessThanOrEqual(70);
      expect(p.top).toBeGreaterThanOrEqual(10);
      expect(p.top).toBeLessThanOrEqual(80);
    }
  });

  it("picks a palette colour when none is saved", () => {
    expect(calendarColor("#112233", 0)).toBe("#112233");
    expect(calendarColor("", 1)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

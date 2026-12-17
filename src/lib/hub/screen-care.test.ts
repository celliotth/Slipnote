import { describe, expect, it } from "vitest";
import {
  rowSpot,
  ROW_MOVE_MS,
  calendarColor,
  inPhotoBreak,
  isQuietTime,
  minutesSinceQuietEnd,
  pixelChangeFor,
  nightClockPosition,
  parseHm,
  pixelShiftOffset,
  layoutDrift,
  DRIFT_SCALE,
  DRIFT_VMIN,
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

  it("drifts the layout to a new spot every 30 minutes, staying inside the screen", () => {
    const half = 30 * 60_000;
    for (let i = 0; i < 20; i++) {
      const o = layoutDrift(i * half);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(DRIFT_VMIN);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(DRIFT_VMIN);
      expect(layoutDrift(i * half + half - 1)).toEqual(o);
      expect(layoutDrift((i + 1) * half)).not.toEqual(o);
    }
    // The 6px nudge plus the drift fit in the room the shrink leaves, on short sides from 750 to 2160px.
    for (const shortSide of [750, 768, 1080, 1440, 2160]) {
      const room = (shortSide * (1 - DRIFT_SCALE)) / 2; // the element is at least the short side
      expect(6 + (DRIFT_VMIN * shortSide) / 100).toBeLessThanOrEqual(room);
    }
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

describe("rowSpot", () => {
  it("walks left, middle, right every few minutes", () => {
    expect([0, 1, 2, 3].map((n) => rowSpot(n * ROW_MOVE_MS))).toEqual([0, 1, 2, 0]);
    expect(rowSpot(ROW_MOVE_MS - 1)).toBe(0);
  });
});

describe("waking up in the morning", () => {
  it("counts minutes since night mode ended", () => {
    expect(minutesSinceQuietEnd(parseHm("05:30")!, "00:00", "05:30")).toBe(0);
    expect(minutesSinceQuietEnd(parseHm("05:44")!, "00:00", "05:30")).toBe(14);
    expect(minutesSinceQuietEnd(parseHm("23:59")!, "00:00", "05:30")).toBe(1109);
    expect(minutesSinceQuietEnd(parseHm("03:00")!, "00:00", "05:30")).toBeNull();
    expect(minutesSinceQuietEnd(parseHm("06:10")!, "23:00", "06:00")).toBe(10);
    expect(minutesSinceQuietEnd(parseHm("06:10")!, "06:00", "06:00")).toBeNull();
  });

  it("lowers the webcam's bar in a dark room", () => {
    expect(pixelChangeFor(200)).toBe(22);
    expect(pixelChangeFor(50)).toBe(15);
    expect(pixelChangeFor(10)).toBe(9);
  });
});

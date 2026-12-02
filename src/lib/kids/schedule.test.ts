import { describe, expect, it } from "vitest";
import { choreDueToday, describeDays, normalizeDays, parseDays } from "./schedule";

describe("chore schedules", () => {
  it("reads and cleans day lists", () => {
    expect(parseDays("3,1,1,9,x")).toEqual([1, 3]);
    expect(parseDays("")).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(normalizeDays([5, 1, 5, 12])).toBe("1,5");
  });
  it("uses the household's own weekday", () => {
    // 03:00 UTC on Thursday is still Wednesday evening in Chicago
    const now = new Date("2026-12-03T03:00:00Z");
    expect(choreDueToday("3", "America/Chicago", now)).toBe(true);
    expect(choreDueToday("4", "America/Chicago", now)).toBe(false);
  });
  it("describes common patterns", () => {
    expect(describeDays("1,2,3,4,5,6,7")).toBe("Every day");
    expect(describeDays("1,2,3,4,5")).toBe("Weekdays");
    expect(describeDays("6,7")).toBe("Weekends");
    expect(describeDays("2,4")).toBe("Tue, Thu");
  });
});

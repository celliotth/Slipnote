import { describe, expect, it } from "vitest";
import { mealSlotFor } from "./tonight";

describe("mealSlotFor", () => {
  it("finds the Monday of the week and today's dinner field", () => {
    // Wed 2 Dec 2026, 9pm in Chicago is already Thu 3 Dec in UTC: the household's own day wins.
    expect(mealSlotFor("America/Chicago", new Date("2026-12-03T03:00:00Z"))).toEqual({ weekStart: "2026-11-30", field: "dinnerWed" });
    expect(mealSlotFor("America/Chicago", new Date("2026-12-06T18:00:00Z"))).toEqual({ weekStart: "2026-11-30", field: "dinnerSun" });
    expect(mealSlotFor("America/Chicago", new Date("2026-12-07T18:00:00Z"))).toEqual({ weekStart: "2026-12-07", field: "dinnerMon" });
  });
});

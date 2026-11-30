import { describe, expect, it } from "vitest";
import { shouldTriggerDailyPrint } from "./household-time";

/** Worker restart safety: same localDate must not schedule twice (DB unique + pre-check). */
describe("daily scheduler worker dedupe contract", () => {
  it("treats lastPrintedLocalDate as authoritative for the day", () => {
    const now = new Date("2026-11-30T18:00:00.000Z");
    const first = shouldTriggerDailyPrint({
      enabled: true,
      dailyPrintTime: "07:00",
      timeZone: "America/Chicago",
      now,
      lastPrintedLocalDate: null,
    });
    expect(first.trigger).toBe(false);
    const second = shouldTriggerDailyPrint({
      enabled: true,
      dailyPrintTime: "07:00",
      timeZone: "America/Chicago",
      now,
      lastPrintedLocalDate: first.localDate,
    });
    expect(second.trigger).toBe(false);
  });
});
import { describe, expect, it } from "vitest";
import { shouldTriggerDailyPrint } from "./household-time";

describe("daily scheduler dedupe", () => {
  const base = {
    enabled: true,
    dailyPrintTime: "07:00",
    timeZone: "America/Chicago",
  };

  it("does not trigger when already printed for local date", () => {
    const now = new Date("2026-11-30T13:00:00.000Z");
    const { trigger } = shouldTriggerDailyPrint({
      ...base,
      now,
      lastPrintedLocalDate: "2026-11-30",
    });
    expect(trigger).toBe(false);
  });

  it("triggers once at scheduled local time", () => {
    const now = new Date("2026-11-30T13:00:00.000Z"); // 07:00 CST
    const { trigger, localDate } = shouldTriggerDailyPrint({
      ...base,
      now,
      lastPrintedLocalDate: null,
    });
    expect(localDate).toBe("2026-11-30");
    expect(trigger).toBe(true);
  });

  it("skips when disabled", () => {
    const { trigger } = shouldTriggerDailyPrint({
      ...base,
      enabled: false,
      now: new Date(),
      lastPrintedLocalDate: null,
    });
    expect(trigger).toBe(false);
  });
});
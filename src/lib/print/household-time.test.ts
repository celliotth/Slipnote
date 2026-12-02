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

  it("still prints if the app was busy at the exact minute (within the grace window)", () => {
    const now = new Date("2026-11-30T14:45:00.000Z"); // 08:45 CST, scheduled 07:00
    expect(shouldTriggerDailyPrint({ ...base, now, lastPrintedLocalDate: null }).trigger).toBe(true);
  });

  it("does not print before the scheduled time", () => {
    const now = new Date("2026-11-30T12:59:00.000Z"); // 06:59 CST
    expect(shouldTriggerDailyPrint({ ...base, now, lastPrintedLocalDate: null }).trigger).toBe(false);
  });

  it("does not print hours late (for example when the feature is switched on in the evening)", () => {
    const now = new Date("2026-11-30T23:00:00.000Z"); // 17:00 CST
    expect(shouldTriggerDailyPrint({ ...base, now, lastPrintedLocalDate: null }).trigger).toBe(false);
  });

  it("does not print twice in one day", () => {
    const now = new Date("2026-11-30T13:30:00.000Z");
    expect(shouldTriggerDailyPrint({ ...base, now, lastPrintedLocalDate: "2026-11-30" }).trigger).toBe(false);
  });
});

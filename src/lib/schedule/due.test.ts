import { describe, expect, it } from "vitest";
import { scheduledNoteDue } from "./due";

describe("scheduledNoteDue", () => {
  it("fires yearly birthdays on the right local day and time", () => {
    const now = new Date("2026-03-15T14:00:00.000Z");
    const r = scheduledNoteDue({
      recurrence: "YEARLY",
      scheduledAt: null,
      yearlyMonth: 3,
      yearlyDay: 15,
      triggerTime: "09:00",
      timeZone: "America/Chicago",
      now,
    });
    expect(r.due).toBe(true);
    expect(r.fireKey).toBe("2026-03-15");
  });

  it("fires one-time after scheduled instant", () => {
    const scheduledAt = new Date("2026-06-01T15:30:00.000Z");
    const before = scheduledNoteDue({
      recurrence: "ONCE",
      scheduledAt,
      yearlyMonth: null,
      yearlyDay: null,
      triggerTime: "09:00",
      timeZone: "UTC",
      now: new Date("2026-06-01T15:29:00.000Z"),
    });
    expect(before.due).toBe(false);

    const after = scheduledNoteDue({
      recurrence: "ONCE",
      scheduledAt,
      yearlyMonth: null,
      yearlyDay: null,
      triggerTime: "09:00",
      timeZone: "UTC",
      now: new Date("2026-06-01T15:31:00.000Z"),
    });
    expect(after.due).toBe(true);
    expect(after.fireKey).toBe("2026-06-01T15:30");
  });
});
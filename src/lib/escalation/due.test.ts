import { describe, expect, it } from "vitest";
import { escalationDue } from "./due";

describe("escalation due", () => {
  it("fires within 15m window after local time", () => {
    const now = new Date("2026-06-01T23:05:00.000Z");
    const r = escalationDue({
      enabled: true,
      localTime: "18:00",
      timeZone: "America/Chicago",
      now,
    });
    expect(r.due).toBe(true);
    expect(r.fireKey).toContain("18:00");
  });
});
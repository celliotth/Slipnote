import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { googleDateToHouseholdStart } from "./sync";

describe("Google all-day events", () => {
  it("start at midnight in the household's time zone, not UTC", () => {
    // Midnight in Chicago in December is 06:00 UTC; UTC midnight would show the event the evening before.
    expect(googleDateToHouseholdStart("2026-12-13", "America/Chicago").toISOString()).toBe("2026-12-13T06:00:00.000Z");
    expect(googleDateToHouseholdStart("2026-07-04", "America/Chicago").toISOString()).toBe("2026-07-04T05:00:00.000Z");
  });
});

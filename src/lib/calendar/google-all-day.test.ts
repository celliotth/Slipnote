import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { googleDateToHouseholdStart, googleEventTimes } from "./sync";

describe("Google all-day events", () => {
  it("start at midnight in the household's time zone, not UTC", () => {
    // Midnight in Chicago in December is 06:00 UTC; UTC midnight would show the event the evening before.
    expect(googleDateToHouseholdStart("2026-12-13", "America/Chicago").toISOString()).toBe("2026-12-13T06:00:00.000Z");
    expect(googleDateToHouseholdStart("2026-07-04", "America/Chicago").toISOString()).toBe("2026-07-04T05:00:00.000Z");
  });
});

describe("Google event times", () => {
  it("gives a timed event with no length one minute, not a whole day", () => {
    const t = googleEventTimes(
      { start: { dateTime: "2026-12-13T09:00:00-06:00" }, end: { dateTime: "2026-12-13T09:00:00-06:00" } },
      "America/Chicago",
    );
    expect(t.allDay).toBe(false);
    expect(t.endAt.getTime() - t.startAt.getTime()).toBe(60_000);
  });

  it("keeps a normal timed event's own end", () => {
    const t = googleEventTimes(
      { start: { dateTime: "2026-12-13T09:00:00-06:00" }, end: { dateTime: "2026-12-13T10:30:00-06:00" } },
      "America/Chicago",
    );
    expect(t.endAt.toISOString()).toBe("2026-12-13T16:30:00.000Z");
  });

  it("stores an all-day event as household midnight to the next midnight", () => {
    const t = googleEventTimes({ start: { date: "2026-12-13" }, end: { date: "2026-12-14" } }, "America/Chicago");
    expect(t.allDay).toBe(true);
    expect(t.startAt.toISOString()).toBe("2026-12-13T06:00:00.000Z");
    expect(t.endAt.toISOString()).toBe("2026-12-14T06:00:00.000Z");
  });
});

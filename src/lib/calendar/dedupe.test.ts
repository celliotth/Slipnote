import { describe, expect, it } from "vitest";
import { dedupeEvents } from "./dedupe";

const TZ = "America/Chicago";
const ev = (id: string, title: string, start: string, end: string, allDay = false) => ({
  id,
  title,
  startAt: new Date(start),
  endAt: new Date(end),
  allDay,
});

describe("same event on several calendars", () => {
  it("shows an event once when the name, start and end match", () => {
    const out = dedupeEvents(
      [
        ev("a", "Troop meeting", "2026-12-18T00:30:00Z", "2026-12-18T02:00:00Z"),
        ev("b", "  troop  Meeting ", "2026-12-18T00:30:00Z", "2026-12-18T02:00:00Z"),
        ev("c", "Troop meeting", "2026-12-19T00:30:00Z", "2026-12-19T02:00:00Z"),
        ev("d", "Troop meeting", "2026-12-18T01:00:00Z", "2026-12-18T02:00:00Z"),
        ev("e", "Band concert", "2026-12-18T00:30:00Z", "2026-12-18T02:00:00Z"),
      ],
      TZ,
    );
    expect(out.map((e) => e.id)).toEqual(["a", "c", "d", "e"]);
  });

  it("matches all-day events by local day, and never an all-day with a timed one", () => {
    const out = dedupeEvents(
      [
        ev("a", "No school", "2026-12-21T06:00:00Z", "2026-12-22T06:00:00Z", true),
        ev("b", "No school", "2026-12-21T12:00:00Z", "2026-12-22T12:00:00Z", true),
        ev("c", "No school", "2026-12-21T06:00:00Z", "2026-12-22T06:00:00Z"),
      ],
      TZ,
    );
    expect(out.map((e) => e.id)).toEqual(["a", "c"]);
  });

  it("keeps a longer event that starts with a shorter one", () => {
    const out = dedupeEvents(
      [
        ev("a", "Grandma visiting", "2026-12-20T06:00:00Z", "2026-12-21T06:00:00Z", true),
        ev("b", "Grandma visiting", "2026-12-20T06:00:00Z", "2026-12-25T06:00:00Z", true),
      ],
      TZ,
    );
    expect(out).toHaveLength(2);
  });

  it("never merges events with no real name", () => {
    const out = dedupeEvents(
      [
        ev("a", "Busy", "2026-12-18T15:00:00Z", "2026-12-18T16:00:00Z"),
        ev("b", "Busy", "2026-12-18T15:00:00Z", "2026-12-18T16:00:00Z"),
        ev("c", "(Event)", "2026-12-18T15:00:00Z", "2026-12-18T16:00:00Z"),
        ev("d", "(Event)", "2026-12-18T15:00:00Z", "2026-12-18T16:00:00Z"),
      ],
      TZ,
    );
    expect(out).toHaveLength(4);
  });
});

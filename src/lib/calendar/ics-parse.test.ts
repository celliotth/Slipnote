import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { parseIcsEventsInWindow } from "./ics-parse";

const WINDOW_START = DateTime.fromISO("2026-11-29T06:00:00.000Z").toJSDate();
const WINDOW_END = DateTime.fromISO("2026-12-03T06:00:00.000Z").toJSDate();

const FIXTURE = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Slipnote//Test//EN
BEGIN:VEVENT
UID:allday-1
DTSTART;VALUE=DATE:20261130
DTEND;VALUE=DATE:20261201
SUMMARY:All Day Errand
END:VEVENT
BEGIN:VEVENT
UID:tz-chicago-1
DTSTART;TZID=America/Chicago:20261130T090000
DTEND;TZID=America/Chicago:20261130T100000
SUMMARY:Morning dentist
LOCATION:Main St
END:VEVENT
BEGIN:VEVENT
UID:recurring-daily
DTSTART;TZID=America/Chicago:20261130T090000
DTEND;TZID=America/Chicago:20261130T093000
RRULE:FREQ=DAILY;COUNT=3
SUMMARY:Daily standup
END:VEVENT
END:VCALENDAR`;

describe("parseIcsEventsInWindow", () => {
  it("parses all-day events", () => {
    const events = parseIcsEventsInWindow(FIXTURE, WINDOW_START, WINDOW_END);
    const allDay = events.find((e) => e.title === "All Day Errand");
    expect(allDay).toBeDefined();
    expect(allDay?.allDay).toBe(true);
  });

  it("parses TZID timed events in local zone", () => {
    const events = parseIcsEventsInWindow(FIXTURE, WINDOW_START, WINDOW_END);
    const appt = events.find((e) => e.title === "Morning dentist");
    expect(appt?.location).toBe("Main St");
    const local = DateTime.fromJSDate(appt!.startAt, { zone: "utc" }).setZone("America/Chicago");
    expect(local.hour).toBe(9);
  });

  it("expands recurring instances in the window", () => {
    const events = parseIcsEventsInWindow(FIXTURE, WINDOW_START, WINDOW_END);
    const standups = events.filter((e) => e.title === "Daily standup");
    expect(standups.length).toBeGreaterThanOrEqual(2);
  });
});
import { describe as d2, it as it2, expect as ex2 } from "vitest";

d2("google-style feeds", () => {
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "DTSTART;TZID=America/Chicago:20240101T170000", "DTEND;TZID=America/Chicago:20240101T180000",
    "RRULE:FREQ=WEEKLY;BYDAY=TU", "EXDATE;TZID=America/Chicago:20261208T170000", "UID:w@x", "SUMMARY:Soccer", "END:VEVENT",
    "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261202", "DTEND;VALUE=DATE:20261203", "UID:a@x", "SUMMARY:Trash", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  it2("skips excluded dates of a repeating event", () => {
    const r = parseIcsEventsInWindow(ics, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-20T00:00:00Z"), "America/Chicago");
    const soccer = r.filter((e) => e.title === "Soccer").map((e) => e.startAt.toISOString());
    ex2(soccer).toEqual(["2026-12-01T23:00:00.000Z", "2026-12-15T23:00:00.000Z"]);
  });
  it2("keeps an all-day event on its own calendar day in the household zone", () => {
    const r = parseIcsEventsInWindow(ics, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-20T00:00:00Z"), "America/Chicago");
    const t = r.find((e) => e.title === "Trash")!;
    ex2(t.allDay).toBe(true);
    ex2(t.startAt.toISOString()).toBe("2026-12-02T06:00:00.000Z");
    ex2(t.endAt.toISOString()).toBe("2026-12-03T06:00:00.000Z");
  });
});

describe("moved and cancelled repeats (RECURRENCE-ID)", () => {
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:weekly-1", "DTSTART;TZID=America/Chicago:20261201T090000", "DTEND;TZID=America/Chicago:20261201T100000",
    "RRULE:FREQ=DAILY;COUNT=5", "EXDATE;TZID=America/Chicago:20261203T090000", "SUMMARY:Practice", "END:VEVENT",
    "BEGIN:VEVENT", "UID:weekly-1", "RECURRENCE-ID;TZID=America/Chicago:20261202T090000",
    "DTSTART;TZID=America/Chicago:20261202T130000", "DTEND;TZID=America/Chicago:20261202T140000", "SUMMARY:Practice (moved)", "END:VEVENT",
    "BEGIN:VEVENT", "UID:weekly-1", "RECURRENCE-ID;TZID=America/Chicago:20261204T090000", "STATUS:CANCELLED",
    "DTSTART;TZID=America/Chicago:20261204T090000", "DTEND;TZID=America/Chicago:20261204T100000", "SUMMARY:Practice", "END:VEVENT",
    "BEGIN:VEVENT", "UID:no-start", "SUMMARY:Broken", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const from = new Date("2026-11-30T06:00:00Z");
  const to = new Date("2026-12-10T06:00:00Z");

  it("does not crash and uses the moved time instead of the original", () => {
    const events = parseIcsEventsInWindow(ics, from, to, "America/Chicago");
    const hours = events.map((e) => [DateTime.fromJSDate(e.startAt, { zone: "America/Chicago" }).toFormat("dd HH"), e.title]);
    expect(hours).toEqual([
      ["01 09", "Practice"],
      ["02 13", "Practice (moved)"],
      ["05 09", "Practice"],
    ]);
  });
});

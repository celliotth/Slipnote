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
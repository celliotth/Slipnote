import { describe, expect, it } from "vitest";
import { analyzeIcsFeed } from "./diagnose";

const NOW = new Date("2026-12-02T15:00:00Z");
const cal = (events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (uid: string, start: string, end: string, title: string) =>
  ["BEGIN:VEVENT", `UID:${uid}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${title}`, "END:VEVENT"].join("\r\n");

describe("analyzeIcsFeed", () => {
  it("spots a web page where a calendar should be", () => {
    const r = analyzeIcsFeed("<html><body>Sign in</body></html>", "America/Chicago", NOW);
    expect(r.looksLikeCalendar).toBe(false);
    expect(r.hint).toMatch(/Secret address in iCal format/);
  });
  it("says so when the calendar is empty", () => {
    const r = analyzeIcsFeed(cal([]), "America/Chicago", NOW);
    expect(r.problem).toMatch(/empty/);
    expect(r.eventsInFile).toBe(0);
  });
  it("lists what is coming up", () => {
    const r = analyzeIcsFeed(cal([ev("a", "20261203T150000Z", "20261203T160000Z", "Dentist"), ev("b", "20261204T150000Z", "20261204T160000Z", "Soccer")]), "America/Chicago", NOW);
    expect(r.problem).toBeNull();
    expect(r.eventsInFile).toBe(2);
    expect(r.upcoming.map((u) => u.title)).toEqual(["Dentist", "Soccer"]);
    expect(r.upcoming[0]!.when).toBe("Thu Dec 3, 9:00 AM");
  });
  it("explains events that are all far away", () => {
    const r = analyzeIcsFeed(cal([ev("a", "20271203T150000Z", "20271203T160000Z", "Next year")]), "America/Chicago", NOW);
    expect(r.problem).toMatch(/none from the last 30 days/);
  });
  it("explains events that are all in the past", () => {
    const r = analyzeIcsFeed(cal([ev("a", "20261120T150000Z", "20261120T160000Z", "Old")]), "America/Chicago", NOW);
    expect(r.problem).toMatch(/already over/);
  });
});

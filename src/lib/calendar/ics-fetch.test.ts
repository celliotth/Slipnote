import { describe, expect, it } from "vitest";
import { icsStatusMessage, normalizeIcsUrl } from "./ics-fetch";

describe("normalizeIcsUrl", () => {
  it("turns webcal links into https", () => {
    expect(normalizeIcsUrl(" webcal://p01-caldav.icloud.com/published/2/abc ")).toBe("https://p01-caldav.icloud.com/published/2/abc");
    expect(normalizeIcsUrl("https://x.test/a.ics")).toBe("https://x.test/a.ics");
  });
});

describe("icsStatusMessage", () => {
  it("explains Google's public address on a private calendar", () => {
    expect(icsStatusMessage(404, "https://calendar.google.com/calendar/ical/me%40gmail.com/public/basic.ics")).toMatch(/Public address/);
  });
  it("explains a Google share link", () => {
    expect(icsStatusMessage(401, "https://calendar.google.com/calendar/u/0?cid=abc")).toMatch(/share or web link/);
  });
  it("explains a reset Google secret address", () => {
    expect(icsStatusMessage(404, "https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc/basic.ics")).toMatch(/no longer works/);
  });
  it("gives a plain reason for other servers", () => {
    expect(icsStatusMessage(401, "https://outlook.office365.com/owa/calendar/x/reachcalendar.ics")).toMatch(/not allowed/);
    expect(icsStatusMessage(500)).toMatch(/try again/);
  });
});

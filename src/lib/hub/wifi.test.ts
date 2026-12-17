import { describe, expect, it } from "vitest";
import { escapeWifiValue, wifiPayload, wifiQrSvg } from "./wifi";
import { wifiSpot } from "./screen-care";
import { schoolDayFromTitles } from "./calendar";

describe("guest Wi-Fi QR", () => {
  it("escapes the characters the format reserves", () => {
    expect(escapeWifiValue('a;b,c:d"e\\f')).toBe('a\\;b\\,c\\:d\\"e\\\\f');
  });

  it("builds the join payload phones understand", () => {
    expect(wifiPayload("Home Guest", "pa;ss", "WPA", false)).toBe("WIFI:T:WPA;S:Home Guest;P:pa\\;ss;;");
    expect(wifiPayload("Cafe", "ignored", "nopass", true)).toBe('WIFI:T:nopass;S:"Cafe";H:true;;');
    expect(wifiPayload("Guest", "x", "WPA", false)).toBe("WIFI:T:WPA;S:Guest;P:x;;");
  });

  it("makes an SVG", async () => {
    expect(await wifiQrSvg("WIFI:T:WPA;S:x;P:y;;")).toContain("<svg");
  });

  it("moves every ten minutes and cycles through the spots", () => {
    expect(wifiSpot(0)).toBe(0);
    expect(wifiSpot(599_999)).toBe(0);
    expect(wifiSpot(600_000)).toBe(1);
    expect(wifiSpot(4 * 600_000)).toBe(0);
  });
});

describe("school days", () => {
  it("spots early release and no-school days from event titles", () => {
    expect(schoolDayFromTitles(["Early Release - 1:00 dismissal"])).toBe("early");
    expect(schoolDayFromTitles(["No School - Teacher Work Day"])).toBe("closed");
    expect(schoolDayFromTitles(["Early release", "No school"])).toBe("closed");
    expect(schoolDayFromTitles(["Soccer practice", "Dentist"])).toBe(null);
  });

  it("reads looser phrases only from school calendars", () => {
    // An adult's "holiday break lunch" or "half day" isn't about school...
    expect(schoolDayFromTitles(["Team holiday break lunch", "Half day at work"])).toBe(null);
    // ...but on the school's own calendar it is.
    expect(schoolDayFromTitles([], ["Winter Break"])).toBe("closed");
    expect(schoolDayFromTitles([], ["Half-day for students"])).toBe("early");
  });
});

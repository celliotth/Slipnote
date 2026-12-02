import { describe, expect, it } from "vitest";
import { yesterdayRange } from "./yesterday";

describe("yesterdayRange", () => {
  it("is the local day before today, in the household time zone", () => {
    // 7:00 AM in Chicago on 2 Dec 2026 (UTC-6) = 13:00 UTC
    const { startUtc, endUtc } = yesterdayRange("America/Chicago", new Date("2026-12-02T13:00:00.000Z"));
    expect(startUtc.toISOString()).toBe("2026-12-01T06:00:00.000Z"); // midnight 1 Dec in Chicago
    expect(endUtc.toISOString()).toBe("2026-12-02T05:59:59.999Z"); // last moment of 1 Dec in Chicago
  });

  it("is correct across a daylight-saving change (a 23 hour day)", () => {
    // 8 Mar 2026: clocks go forward in Chicago. Yesterday = 8 Mar when asked on 9 Mar.
    const { startUtc, endUtc } = yesterdayRange("America/Chicago", new Date("2026-03-09T15:00:00.000Z"));
    expect(startUtc.toISOString()).toBe("2026-03-08T06:00:00.000Z");
    expect(endUtc.toISOString()).toBe("2026-03-09T04:59:59.999Z"); // 23 hours later: the day was one hour short
  });
});

import { describe, expect, it } from "vitest";
import { parseDateToken, readSchoolCalendar, repairWords, sameColor, type PdfPage, type PdfText } from "./school-pdf";

const yearOf = (m: number) => (m >= 7 ? 2026 : 2027);
const t = (s: string, x: number, y: number, w = s.length * 4): PdfText => ({ s, x, y, w, h: 7 });

describe("parseDateToken", () => {
  it("reads single dates and ranges across the new year", () => {
    expect(parseDateToken("8/17", yearOf)).toEqual({ start: "2026-08-17", end: "2026-08-17" });
    expect(parseDateToken("10/15 - 10/16", yearOf)).toEqual({ start: "2026-10-15", end: "2026-10-16" });
    expect(parseDateToken("12/21-1/1", yearOf)).toEqual({ start: "2026-12-21", end: "2027-01-01" });
    expect(parseDateToken("Mar 15 - 19", yearOf)).toEqual({ start: "2027-03-15", end: "2027-03-19" });
    expect(parseDateToken("2/30", yearOf)).toBeNull();
    expect(parseDateToken("Room 12", yearOf)).toBeNull();
  });
});

describe("repairWords", () => {
  it("puts back letters a PDF font dropped", () => {
    const vocab = new Set<string>();
    expect(repairWords("Meet the eacher", vocab)).toBe("Meet the Teacher");
    expect(repairWords("Tanksgiving Break - No School", vocab)).toBe("Thanksgiving Break - No School");
    expect(repairWords("District Oces Closed", vocab)).toBe("District Offices Closed");
    expect(repairWords("Labor Day - No School", vocab)).toBe("Labor Day - No School");
  });
});

describe("sameColor", () => {
  it("treats rounding differences as one colour", () => {
    expect(sameColor("#0038a8", "#0038a7")).toBe(true);
    expect(sameColor("#999999", "#c41e3a")).toBe(false);
  });
});

describe("readSchoolCalendar", () => {
  // A tiny page: a list line, one month grid (two rows), and a legend with a grey "No School" swatch.
  const page: PdfPage = {
    texts: [
      t("9/7", 20, 500, 12),
      t("Labor Day - No School", 60, 500),
      t("September 2026", 300, 520),
      // Row 1: 6..12 Sun..Sat, row 2: 13..19
      ...[6, 7, 8, 9, 10, 11, 12].map((d, i) => t(String(d), 280 + i * 20, 500, 5)),
      ...[13, 14, 15, 16, 17, 18, 19].map((d, i) => t(String(d), 280 + i * 20, 488, 5)),
      t("No School", 300, 400),
      t("Early Release Day", 400, 400),
    ],
    fills: [
      // Sep 7 and Sep 14 grey; the legend swatch grey
      { color: "#999999", x0: 292, x1: 312, y0: 498, y1: 510 },
      { color: "#999999", x0: 292, x1: 312, y0: 486, y1: 498 },
      { color: "#999999", x0: 280, x1: 296, y0: 398, y1: 408 },
    ],
    lines: [
      // Sep 18 (Fri) outlined in blue; the legend swatch outlined in blue
      { color: "#0038a8", x0: 372, x1: 392, y0: 486, y1: 486 },
      { color: "#0038a8", x0: 372, x1: 392, y0: 498, y1: 498 },
      { color: "#0038a7", x0: 392, x1: 392, y0: 486, y1: 498 },
      { color: "#0038a8", x0: 380, x1: 396, y0: 398, y1: 398 },
      { color: "#0038a8", x0: 380, x1: 396, y0: 408, y1: 408 },
      { color: "#0038a8", x0: 380, x1: 380, y0: 398, y1: 408 },
      { color: "#0038a8", x0: 396, x1: 396, y0: 398, y1: 408 },
    ],
  };

  it("reads the list, the legend and the coloured days", () => {
    const r = readSchoolCalendar([page], new Date("2026-12-15"));
    expect(r.legend.map((l) => l.label)).toEqual(["No School", "Early Release Day"]);
    expect(r.events).toEqual([
      { start: "2026-09-07", end: "2026-09-07", title: "Labor Day - No School", group: "Dates and holidays" },
      // Sep 7 is grey too, but the list already says No School for it.
      { start: "2026-09-14", end: "2026-09-14", title: "No School", group: "No School" },
      { start: "2026-09-18", end: "2026-09-18", title: "Early Release Day", group: "Early Release Day" },
    ]);
  });

  it("says when a PDF has no text", () => {
    expect(readSchoolCalendar([{ texts: [], fills: [], lines: [] }]).notes[0]).toMatch(/no text/);
  });
});

describe("readSchoolCalendar month grids", () => {
  it("skips the month before's last days at the start of a grid", () => {
    const page: PdfPage = {
      texts: [
        t("October 2026", 300, 520),
        ...[27, 28, 29, 30, 1, 2, 3].map((d, i) => t(String(d), 280 + i * 20, 500, 5)),
        ...[4, 5, 6, 7, 8, 9, 10].map((d, i) => t(String(d), 280 + i * 20, 488, 5)),
        t("No School", 300, 400),
      ],
      fills: [
        { color: "#999999", x0: 352, x1: 372, y0: 498, y1: 510 }, // Oct 1
        { color: "#999999", x0: 280, x1: 296, y0: 398, y1: 408 },
      ],
      lines: [],
    };
    expect(readSchoolCalendar([page]).events).toEqual([{ start: "2026-10-01", end: "2026-10-01", title: "No School", group: "No School" }]);
  });
});

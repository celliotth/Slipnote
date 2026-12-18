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

  it("reads a date and title drawn as one piece, and stops a title at the next date on the line", () => {
    const list: PdfPage = {
      texts: [
        t("8/17 First day of school", 20, 600, 96),
        t("10/12", 20, 580, 20),
        t("Fall Break", 45, 580, 40),
        t("10/20", 100, 580, 20),
        t("Picture Day", 125, 580, 44),
      ],
      fills: [],
      lines: [],
    };
    const r = readSchoolCalendar([list], new Date("2026-12-15"));
    expect(r.events.map((e) => [e.start, e.title])).toEqual([
      ["2026-08-17", "First day of school"],
      ["2026-10-12", "Fall Break"],
      ["2026-10-20", "Picture Day"],
    ]);
  });

  it("takes the school year from the month headings before today's date", () => {
    const grid2027: PdfPage = { ...page, texts: page.texts.map((x) => (x.s === "September 2026" ? { ...x, s: "September 2027" } : x)) };
    const list: PdfPage = { texts: [t("1/5", 20, 600, 12), t("Classes resume", 40, 600)], fills: [], lines: [] };
    const r = readSchoolCalendar([grid2027, list], new Date("2026-12-15"));
    expect(r.events.find((e) => e.title === "Classes resume")?.start).toBe("2028-01-05");
  });

  it("doesn't read a printed date as the school year", () => {
    const grid2027: PdfPage = { ...page, texts: [...page.texts.map((x) => (x.s === "September 2026" ? { ...x, s: "September 2027" } : x)), t("Updated 2026-12-01", 20, 20)] };
    const list: PdfPage = { texts: [t("1/5", 20, 600, 12), t("Classes resume", 40, 600)], fills: [], lines: [] };
    const r = readSchoolCalendar([grid2027, list], new Date("2026-12-15"));
    expect(r.events.find((e) => e.title === "Classes resume")?.start).toBe("2028-01-05");
  });

  it("lets a page's own legend win over another page's for the same colour", () => {
    const other: PdfPage = {
      texts: [t("Staff Development", 300, 400)],
      fills: [{ color: "#999999", x0: 280, x1: 296, y0: 398, y1: 408 }],
      lines: [],
    };
    const r = readSchoolCalendar([page, other], new Date("2026-12-15"));
    expect(r.events.some((e) => e.title === "Staff Development")).toBe(false);
  });

  it("gives a day one label when another page's swatch is only nearly the same colour", () => {
    // This page's grey is #999999 and Sep 14 is #9e9e9e; the other page's #a2a2a2 is close to the day
    // but not to this page's swatch, so only this page's meaning counts.
    const between: PdfPage = { ...page, fills: page.fills.map((f, i) => (i === 1 ? { ...f, color: "#9e9e9e" } : f)) };
    const other: PdfPage = {
      texts: [t("Staff Development", 300, 400)],
      fills: [{ color: "#a2a2a2", x0: 280, x1: 296, y0: 398, y1: 408 }],
      lines: [],
    };
    const r = readSchoolCalendar([between, other], new Date("2026-12-15"));
    expect(r.events.filter((e) => e.start === "2026-09-14").map((e) => e.title)).toEqual(["No School"]);
  });

  it("uses a legend on one page for the month grids on another", () => {
    const legendOnly: PdfPage = {
      texts: [t("No School", 300, 400)],
      fills: [{ color: "#999999", x0: 280, x1: 296, y0: 398, y1: 408 }],
      lines: [],
    };
    const gridOnly: PdfPage = {
      texts: page.texts.filter((x) => !["No School", "Early Release Day", "9/7", "Labor Day - No School"].includes(x.s)),
      fills: page.fills.slice(0, 2),
      lines: [],
    };
    const r = readSchoolCalendar([gridOnly, legendOnly], new Date("2026-12-15"));
    expect(r.events.map((e) => [e.start, e.end, e.title])).toEqual([["2026-09-07", "2026-09-07", "No School"], ["2026-09-14", "2026-09-14", "No School"]]);
  });

  it("finds an outlined cell when the day number sits in its corner", () => {
    // Sep 18's cell runs 380..400; the number is drawn at its left edge, not in the middle.
    const corner: PdfPage = {
      ...page,
      lines: [
        { color: "#0038a8", x0: 379, x1: 399, y0: 486, y1: 486 },
        { color: "#0038a8", x0: 379, x1: 399, y0: 498, y1: 498 },
        { color: "#0038a8", x0: 379, x1: 379, y0: 486, y1: 498 },
        { color: "#0038a8", x0: 399, x1: 399, y0: 486, y1: 498 },
        ...page.lines.slice(3),
      ],
    };
    const r = readSchoolCalendar([corner], new Date("2026-12-15"));
    expect(r.events.filter((e) => e.group === "Early Release Day").map((e) => e.start)).toEqual(["2026-09-18"]);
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

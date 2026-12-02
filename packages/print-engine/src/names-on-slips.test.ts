import { describe, expect, it } from "vitest";
import {
  formatFamilyDailyReceipt,
  formatSurpriseRevealReceipt,
  formatTodayCombinedReceipt,
} from "./templates";

const lines = (r: { displayLines: string[] }) => r.displayLines.join("\n");

describe("who a slip is for", () => {
  it("surprise slip says who it is for and who it is from", async () => {
    const r = await formatSurpriseRevealReceipt({
      template: "love",
      toName: "Rhonda",
      fromName: "Chris",
      teaser: "Scan me",
      qrUrl: "http://slipnote.local:43123/reveal/sur_x",
      columns: 48,
    });
    const t = lines(r);
    expect(t).toContain("Surprise for Rhonda");
    expect(t).toContain("From Chris");
    // names come before the teaser and QR
    expect(t.indexOf("Rhonda")).toBeLessThan(t.indexOf("Scan me"));
  });

  it("surprise slip without a recipient keeps the old heading", async () => {
    const r = await formatSurpriseRevealReceipt({
      template: "love",
      teaser: "Scan me",
      qrUrl: "http://x.local/reveal/sur_x",
      columns: 48,
    });
    expect(lines(r)).toContain("Surprise for you");
    expect(lines(r)).not.toContain("From ");
  });

  it("today slip says who it is for, at the top", () => {
    const r = formatTodayCombinedReceipt({
      subtitle: "Today · 2026-12-02",
      forName: "Chris",
      columns: 48,
      events: [],
      todos: [],
    });
    const t = lines(r);
    expect(t).toContain("For Chris");
    expect(t.indexOf("For Chris")).toBeLessThan(t.indexOf("Calendar"));
  });
});

describe("family daily sheet", () => {
  const sheet = () =>
    formatFamilyDailyReceipt({
      columns: 48,
      localDate: "2026-12-02",
      events: [{ timeLabel: "3:30 PM", title: "Soccer practice" }],
      people: [
        { name: "Chris", todos: [{ title: "Call the dentist", done: false }] },
        { name: "Rhonda", todos: [] },
      ],
      everyone: [{ title: "Take out the trash", done: false }],
      kids: [
        {
          name: "Ocho",
          chores: [
            { title: "Make bed", points: 5, done: true },
            { title: "Feed the dog", points: 10, done: false },
          ],
        },
      ],
    });

  it("lists everyone it is for at the top", () => {
    const t = lines(sheet());
    expect(t).toContain("For Chris, Rhonda, Ocho");
    expect(t.indexOf("For Chris, Rhonda, Ocho")).toBeLessThan(t.indexOf("Family calendar"));
  });

  it("has a section for each person, including people with nothing assigned", () => {
    const t = lines(sheet());
    expect(t).toContain("Chris");
    expect(t).toContain("[ ] Call the dentist");
    expect(t).toContain("Rhonda");
    expect(t).toContain("(nothing today)");
    expect(t).toContain("Everyone");
    expect(t).toContain("Take out the trash");
  });

  it("prints each child's chores, with finished ones ticked", () => {
    const t = lines(sheet());
    expect(t).toContain("Ocho's chores");
    expect(t).toContain("[x] Make bed (+5 pts)");
    expect(t).toContain("[ ] Feed the dog (+10 pts)");
  });

  it("says so when a child has no chores today", () => {
    const r = formatFamilyDailyReceipt({
      columns: 48,
      localDate: "2026-12-02",
      events: [],
      people: [],
      everyone: [],
      kids: [{ name: "Ocho", chores: [] }],
    });
    expect(lines(r)).toContain("(no chores today)");
  });
});

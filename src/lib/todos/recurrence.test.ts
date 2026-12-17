import { describe, expect, it } from "vitest";
import { computeRecurrenceResets, dueAfterCompletion, nextOccurrence } from "./recurrence";

const CHICAGO = "America/Chicago";

describe("recurrence", () => {
  it("schedules the next daily occurrence at the household's midnight", () => {
    // 10:00 UTC = 4 AM Central on Nov 30 -> next is Dec 1 00:00 Central (06:00 UTC).
    const next = dueAfterCompletion(new Date("2026-11-30T10:00:00Z"), "daily", CHICAGO);
    expect(next.toISOString()).toBe("2026-12-01T06:00:00.000Z");
  });

  it("keeps a daily task ticked off in the morning done until local midnight, not 6 PM (UTC midnight)", () => {
    const doneAt = new Date("2026-12-17T14:40:00Z"); // 8:40 AM Central
    const row = { id: "a", status: "DONE" as const, recurring: "daily", doneAt, dueAt: dueAfterCompletion(doneAt, "daily", CHICAGO) };
    // 7 PM Central the same day (01:00 UTC next day): still done.
    expect(computeRecurrenceResets([row], new Date("2026-12-18T01:00:00Z"), CHICAGO)).toHaveLength(0);
    // 12:05 AM Central the next day: opens again.
    expect(computeRecurrenceResets([row], new Date("2026-12-18T06:05:00Z"), CHICAGO)).toHaveLength(1);
  });

  it("does not reopen old rows early that were saved with the UTC-midnight due date", () => {
    const row = {
      id: "a",
      status: "DONE" as const,
      recurring: "daily",
      doneAt: new Date("2026-12-17T14:40:00Z"),
      dueAt: new Date("2026-12-18T00:00:00Z"), // what the old code saved
    };
    expect(computeRecurrenceResets([row], new Date("2026-12-18T00:30:00Z"), CHICAGO)).toHaveLength(0);
  });

  it("handles the evening: ticked at 9 PM Central reopens the next local midnight", () => {
    const doneAt = new Date("2026-12-18T03:00:00Z"); // Dec 17 9 PM Central
    expect(dueAfterCompletion(doneAt, "daily", CHICAGO).toISOString()).toBe("2026-12-18T06:00:00.000Z");
  });

  it("resets status to TODO when the next period arrives", () => {
    const patches = computeRecurrenceResets(
      [
        {
          id: "a",
          status: "DONE",
          dueAt: new Date("2026-11-30T06:00:00Z"),
          recurring: "daily",
          doneAt: new Date("2026-11-29T20:00:00Z"),
        },
      ],
      new Date("2026-11-30T12:00:00Z"),
      CHICAGO,
    );
    expect(patches).toHaveLength(1);
    expect(patches[0]?.status).toBe("TODO");
  });

  it("respects a due date pushed out by hand while the item is done", () => {
    const row = {
      id: "a",
      status: "DONE" as const,
      recurring: "weekly",
      doneAt: new Date("2026-12-14T15:00:00Z"),
      dueAt: new Date("2026-12-28T06:00:00Z"),
    };
    expect(computeRecurrenceResets([row], new Date("2026-12-22T12:00:00Z"), CHICAGO)).toHaveLength(0);
    expect(computeRecurrenceResets([row], new Date("2026-12-28T07:00:00Z"), CHICAGO)).toHaveLength(1);
  });

  it("falls back to dueAt when there is no doneAt", () => {
    const row = { id: "a", status: "DONE" as const, recurring: "weekly", doneAt: null, dueAt: new Date("2026-12-10T06:00:00Z") };
    expect(computeRecurrenceResets([row], new Date("2026-12-09T12:00:00Z"), CHICAGO)).toHaveLength(0);
    expect(computeRecurrenceResets([row], new Date("2026-12-10T07:00:00Z"), CHICAGO)).toHaveLength(1);
  });

  it("weekly and monthly land on local midnight, across a DST change too", () => {
    expect(nextOccurrence(new Date("2026-11-30T12:00:00Z"), "weekly", CHICAGO).toISOString()).toBe(
      "2026-12-07T06:00:00.000Z",
    );
    // Mar 2 2027 (CST) + 1 month = Apr 2 2027 00:00 CDT = 05:00 UTC.
    expect(nextOccurrence(new Date("2027-03-02T18:00:00Z"), "monthly", CHICAGO).toISOString()).toBe(
      "2027-04-02T05:00:00.000Z",
    );
  });

  it("ignores items that are not done or not recurring", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(
      computeRecurrenceResets(
        [
          { id: "a", status: "TODO", recurring: "daily", doneAt: null, dueAt: new Date("2026-12-01T06:00:00Z") },
          { id: "b", status: "DONE", recurring: null, doneAt: new Date("2026-12-01T06:00:00Z"), dueAt: null },
        ],
        now,
        CHICAGO,
      ),
    ).toHaveLength(0);
  });
});

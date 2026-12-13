import { describe, expect, it } from "vitest";
import { computeRecurrenceResets, dueAfterCompletion, nextOccurrence } from "./recurrence";

describe("recurrence", () => {
  it("schedules next daily occurrence after completion", () => {
    const doneAt = new Date("2026-11-30T10:00:00Z");
    const next = dueAfterCompletion(doneAt, "daily");
    expect(next.getDate()).toBe(1);
  });

  it("resets status to TODO when next period arrives", () => {
    const patches = computeRecurrenceResets(
      [
        {
          id: "a",
          status: "DONE",
          dueAt: new Date("2026-11-30T00:00:00Z"),
          recurring: "daily",
          doneAt: new Date("2026-11-29T20:00:00Z"),
        },
      ],
      new Date("2026-11-30T12:00:00Z"),
    );
    expect(patches).toHaveLength(1);
    expect(patches[0]?.status).toBe("TODO");
    // A week after the given time, not relative to whenever the test happens to run.
    expect(nextOccurrence(new Date("2026-11-30T12:00:00Z"), "weekly").getTime()).toBeGreaterThan(
      new Date("2026-12-06T12:00:00Z").getTime(),
    );
  });
});
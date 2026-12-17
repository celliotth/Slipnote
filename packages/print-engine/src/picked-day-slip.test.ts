import { describe, expect, it } from "vitest";
import { formatTodayCombinedReceipt } from "./templates";

const text = (r: unknown) => JSON.stringify(r);

describe("slip for a day picked on the calendar", () => {
  it("says 'this day' instead of 'today' when empty", () => {
    const r = formatTodayCombinedReceipt({
      columns: 48,
      subtitle: "Friday, Dec 19 · 2026-12-19",
      dayLabel: "Friday, Dec 19",
      events: [],
      todos: [],
      chores: [],
    });
    expect(text(r)).toContain("Friday, Dec 19");
    expect(text(r)).toContain("(no events this day)");
    expect(text(r)).toContain("(no chores this day)");
    expect(text(r)).not.toContain("(no events today)");
  });
  it("keeps today's wording without a day label", () => {
    const r = formatTodayCombinedReceipt({ columns: 48, events: [], todos: [], chores: [] });
    expect(text(r)).toContain("(no events today)");
  });
});

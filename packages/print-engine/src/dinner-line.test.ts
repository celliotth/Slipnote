import { describe, expect, it } from "vitest";
import { formatFamilyDailyReceipt, formatTodayCombinedReceipt } from "./templates";

const text = (r: { blocks?: unknown }) => JSON.stringify(r);

describe("dinner on the daily slips", () => {
  it("prints tonight's dinner when one is planned", () => {
    const today = formatTodayCombinedReceipt({ columns: 48, events: [], todos: [], extras: { dinner: "Tacos" } });
    const family = formatFamilyDailyReceipt({ columns: 48, localDate: "2026-12-02", events: [], people: [], everyone: [], kids: [], extras: { dinner: "Tacos" } });
    expect(text(today)).toContain("Dinner: Tacos");
    expect(text(family)).toContain("Dinner: Tacos");
  });
  it("prints nothing when no dinner is planned", () => {
    const today = formatTodayCombinedReceipt({ columns: 48, events: [], todos: [], extras: { dinner: null } });
    expect(text(today)).not.toContain("Dinner");
  });
});

import { describe, expect, it } from "vitest";
import { formatMealWeekReceipt } from "./templates";
import { documentToLegacyLines } from "./receipt-blocks";

describe("meal week slip", () => {
  it("lists each day", () => {
    const r = formatMealWeekReceipt({
      weekStart: "2026-11-24",
      columns: 48,
      dinners: {
        Mon: "Tacos",
        Tue: "Soup",
        Wed: "",
        Thu: "",
        Fri: "Pizza",
        Sat: "",
        Sun: "Roast",
      },
    });
    const text = documentToLegacyLines(r.document).join("\n");
    expect(text).toContain("Tacos");
    expect(text).toContain("Pizza");
  });
});
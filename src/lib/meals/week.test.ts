import { describe, expect, it } from "vitest";
import { shoppingTitlesFromMeals } from "./week";

describe("meal week helpers", () => {
  it("extracts shopping items from dinners", () => {
    const items = shoppingTitlesFromMeals({
      id: "x",
      householdId: "h",
      weekStart: "2026-11-24",
      dinnerMon: "tacos, lettuce, cheese",
      dinnerTue: "",
      dinnerWed: "",
      dinnerThu: "",
      dinnerFri: "pizza",
      dinnerSat: "",
      dinnerSun: "",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(items).toContain("tacos");
    expect(items).toContain("lettuce");
    expect(items).toContain("pizza");
  });
});
import { describe, expect, it } from "vitest";
import { parseSpokenDueDate, structureTranscriptHeuristic } from "./heuristic";

describe("structureTranscriptHeuristic", () => {
  it("pulls action items and Friday due dates", () => {
    const now = new Date("2026-11-30T15:00:00Z");
    const result = structureTranscriptHeuristic(
      "We need milk. Remember to call Mom on Friday. Buy flowers tomorrow.",
      ["Shopping"],
      now,
    );
    expect(result.source).toBe("heuristic");
    expect(result.items.length).toBeGreaterThanOrEqual(2);
    const friday = result.items.find((i) => /mom/i.test(i.title));
    expect(friday?.dueAt).toBeTruthy();
    expect(parseSpokenDueDate("do this Friday", now)?.getDay()).toBe(5);
  });

  it("suggests shopping list from keywords", () => {
    const result = structureTranscriptHeuristic("Pick up eggs and butter at the store", []);
    expect(result.suggestedListTitle.toLowerCase()).toContain("shop");
  });
});
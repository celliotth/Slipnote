import { describe, expect, it } from "vitest";
import { formatChoreSlipReceipt } from "./templates";
import { documentToLegacyLines } from "./receipt-blocks";

describe("chore slip layout", () => {
  it("lists chores with points", () => {
    const r = formatChoreSlipReceipt({
      childName: "Sam",
      columns: 48,
      chores: [
        { title: "Dishes", points: 5 },
        { title: "Laundry", points: 10 },
      ],
    });
    const lines = documentToLegacyLines(r.document);
    const text = lines.join("\n");
    expect(text).toContain("Sam");
    expect(text).toContain("Dishes");
    expect(text).toContain("+5 pts");
  });
});
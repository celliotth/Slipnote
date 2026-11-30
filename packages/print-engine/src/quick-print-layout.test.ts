import { describe, expect, it } from "vitest";
import { formatQuickPrintReceipt } from "./templates";
import { documentToLegacyLines } from "./receipt-blocks";

describe("formatQuickPrintReceipt", () => {
  it("renders thinking-of-you template with body", () => {
    const receipt = formatQuickPrintReceipt({
      template: "thinking",
      body: "Miss you lots 💛",
      columns: 32,
    });
    const text = documentToLegacyLines(receipt.document).join("\n");
    expect(text.toLowerCase()).toContain("thinking of you");
    expect(text).toContain("Miss you");
    expect(text).toContain("💛");
  });
});
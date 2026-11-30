import { describe, expect, it } from "vitest";
import { formatSurpriseRevealReceipt } from "./templates";

describe("formatSurpriseRevealReceipt", () => {
  it("omits body and includes teaser + qr path", async () => {
    const receipt = await formatSurpriseRevealReceipt({
      template: "love",
      teaser: "Scan me ❤️",
      qrUrl: "https://example.com/reveal/sur_test",
      columns: 32,
    });
    const text = receipt.displayLines.join("\n");
    expect(text).toContain("Scan me");
    expect(text.toLowerCase()).not.toContain("secret message");
  });
});
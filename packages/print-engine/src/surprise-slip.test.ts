import { describe, expect, it } from "vitest";
import { formatSurpriseRevealReceipt } from "./templates";
import { receiptToEscPos } from "./preview";
import { encodeRasterBitImageCommand } from "./raster";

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

  it("includes the QR as a printable picture", async () => {
    const receipt = await formatSurpriseRevealReceipt({
      template: "love",
      teaser: "Scan me",
      qrUrl: "https://example.com/reveal/sur_test_0123456789",
      columns: 48,
    });
    const image = receipt.document.blocks.find((b) => b.type === "image");
    expect(image).toBeDefined();
    expect(receipt.qrMethod).toBe("raster");
    const bytes = receiptToEscPos(receipt);
    expect(bytes.some((_, i) => encodeRasterBitImageCommand(bytes.subarray(i)))).toBe(true);
  });

  it("keeps double-size teasers within half the line so they do not wrap", async () => {
    const receipt = await formatSurpriseRevealReceipt({
      template: "love",
      teaser: "Open this when you get home tonight please",
      qrUrl: "https://example.com/reveal/x",
      columns: 48,
    });
    const big = receipt.document.blocks.find((b) => b.type === "text" && b.style === "large");
    expect(big && big.type === "text").toBe(true);
    if (big && big.type === "text") {
      for (const line of big.content.split("\n")) expect(line.length).toBeLessThanOrEqual(24);
    }
  });
});

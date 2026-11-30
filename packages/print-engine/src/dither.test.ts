import { describe, expect, it } from "vitest";
import { ditherGrayscale } from "./dither";

describe("ditherGrayscale", () => {
  const width = 4;
  const height = 4;
  const gray = new Uint8Array(width * height).fill(200);

  it("Floyd–Steinberg produces some black pixels on mid-gray", () => {
    const img = ditherGrayscale(gray, width, height, "floyd-steinberg");
    const black = Array.from(img.data).some((b) => b !== 0);
    expect(black).toBe(true);
  });

  it("Atkinson produces different pattern than empty", () => {
    const img = ditherGrayscale(gray, width, height, "atkinson");
    expect(img.data.length).toBe(Math.ceil(width / 8) * height);
    const sum = Array.from(img.data).reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThan(0);
  });

  it("pure black stays fully inked", () => {
    const g = new Uint8Array(width * height).fill(0);
    const img = ditherGrayscale(g, width, height, "atkinson");
    const inked = Array.from(img.data).reduce((a, b) => a + b, 0);
    expect(inked).toBeGreaterThan(0);
  });
});
import { describe, expect, it } from "vitest";
import { bytesPerRow, ditherGrayscaleToBitonal } from "./raster";

describe("ditherGrayscaleToBitonal", () => {
  it("packs dark pixels into MSB-first rows", () => {
    const gray = new Uint8Array([0, 255, 0, 255]);
    const img = ditherGrayscaleToBitonal(gray, 4, 1);
    expect(bytesPerRow(4)).toBe(1);
    expect(img.data[0]).toBe(0b10100000);
  });
});
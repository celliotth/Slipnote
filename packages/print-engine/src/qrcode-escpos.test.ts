import { describe, expect, it } from "vitest";
import { encodeQrNative, encodeQrWithFallback, gsQrStoreStartsWith } from "./qrcode-escpos";
import { encodeRasterBitImage, encodeRasterBitImageCommand } from "./raster";

describe("QR ESC/POS", () => {
  it("emits GS ( k store header for native QR", () => {
    const buf = encodeQrNative("https://example.com");
    expect(gsQrStoreStartsWith(buf)).toBe(true);
  });

  it("falls back to raster for very long payloads", async () => {
    const long = "x".repeat(600);
    const out = await encodeQrWithFallback(long, 64);
    expect(out.method).toBe("raster");
    expect(out.image).toBeDefined();
    expect(out.buffer.some((_, i) => encodeRasterBitImageCommand(out.buffer.subarray(i)))).toBe(
      true,
    );
  });
});

describe("raster GS v 0", () => {
  it("prefixes raster commands", () => {
    const img = {
      widthPx: 8,
      heightPx: 8,
      data: new Uint8Array([0xff, 0x00]),
    };
    const buf = encodeRasterBitImage(img);
    expect(buf[0]).toBe(0x1d);
    expect(buf[1]).toBe(0x76);
    expect(buf[2]).toBe(0x30);
  });
});
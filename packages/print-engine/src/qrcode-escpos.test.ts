import { afterEach, describe, expect, it } from "vitest";
import { encodeQrNative, encodeQrWithFallback, gsQrStoreStartsWith, qrModulePx } from "./qrcode-escpos";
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

describe("QR defaults", () => {
  const original = process.env.SLIPNOTE_QR_MODE;
  afterEach(() => {
    if (original === undefined) delete process.env.SLIPNOTE_QR_MODE;
    else process.env.SLIPNOTE_QR_MODE = original;
  });

  it("prints a short link as a picture by default, which every printer understands", async () => {
    delete process.env.SLIPNOTE_QR_MODE;
    const out = await encodeQrWithFallback("https://example.com/reveal/abc");
    expect(out.method).toBe("raster");
    expect(gsQrStoreStartsWith(out.buffer)).toBe(false);
    expect(out.buffer.some((_, i) => encodeRasterBitImageCommand(out.buffer.subarray(i)))).toBe(true);
  });

  it("uses the printer's own QR command only when asked", async () => {
    process.env.SLIPNOTE_QR_MODE = "native";
    const out = await encodeQrWithFallback("https://example.com/reveal/abc");
    expect(out.method).toBe("native");
    expect(gsQrStoreStartsWith(out.buffer)).toBe(true);
  });

  it("native QR sets model, size and error level, and stores with m=0x30", () => {
    const buf = encodeQrNative("hi", 6);
    const hex = buf.toString("hex");
    expect(hex).toContain("1d286b0400314132" + "00"); // model 2
    expect(hex).toContain("1d286b0300314306"); // module size 6
    expect(hex).toContain("1d286b0300314531"); // error level M
    expect(hex).toContain("1d286b05003150" + "30"); // store, m = 0x30
  });

  it("makes the QR about 320 dots wide so phones scan it easily", () => {
    for (const size of [21, 25, 29, 33, 41]) {
      const px = qrModulePx(size);
      expect((size + 8) * px).toBeGreaterThan(250);
      expect((size + 8) * px).toBeLessThanOrEqual(576);
    }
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
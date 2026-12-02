import { afterEach, describe, expect, it } from "vitest";
import { cut, feed, encodePrinterText, text, feedBeforeCut, DEFAULT_FEED_BEFORE_CUT } from "./escpos";
import { escPosHasCutCommand, receiptToEscPos } from "./preview";
import { formatTestReceipt } from "./templates";

describe("ESC/POS", () => {
  it("includes cut command at end of receipt", () => {
    const r = formatTestReceipt(48);
    const buf = receiptToEscPos(r);
    expect(escPosHasCutCommand(buf)).toBe(true);
    // partial cut (GS V 1), preceded by a feed that carries the text past the blade plus a margin
    expect(buf.subarray(buf.length - 3).equals(cut(true))).toBe(true);
    expect(buf.subarray(buf.length - 3 - 3, buf.length - 3).equals(feed(DEFAULT_FEED_BEFORE_CUT))).toBe(true);
  });

  describe("bottom margin (feed before cut)", () => {
    const original = process.env.SLIPNOTE_FEED_LINES;
    afterEach(() => {
      if (original === undefined) delete process.env.SLIPNOTE_FEED_LINES;
      else process.env.SLIPNOTE_FEED_LINES = original;
    });
    it("defaults to 12 lines (about 2 inches: the cutter gap plus an inch of margin)", () => {
      delete process.env.SLIPNOTE_FEED_LINES;
      expect(feedBeforeCut()).toBe(12);
    });
    it("can be changed with SLIPNOTE_FEED_LINES", () => {
      process.env.SLIPNOTE_FEED_LINES = "15";
      expect(feedBeforeCut()).toBe(15);
      const buf = receiptToEscPos(formatTestReceipt(48));
      expect([...buf.subarray(buf.length - 6, buf.length - 3)]).toEqual([0x1b, 0x64, 15]);
    });
    it("ignores nonsense and out-of-range values", () => {
      for (const bad of ["abc", "-3", "500", ""]) {
        process.env.SLIPNOTE_FEED_LINES = bad;
        expect(feedBeforeCut()).toBe(12);
      }
    });
  });

  it("starts every job with ESC @ (initialize)", () => {
    const buf = receiptToEscPos(formatTestReceipt(48));
    expect([...buf.subarray(0, 2)]).toEqual([0x1b, 0x40]);
  });

  it("uses a partial cut, not a full cut", () => {
    expect([...cut(true)]).toEqual([0x1d, 0x56, 0x01]);
    expect([...cut(false)]).toEqual([0x1d, 0x56, 0x00]);
  });

  it("test receipt uses configured columns", () => {
    const r48 = formatTestReceipt(48);
    const buf = receiptToEscPos(r48);
    expect(escPosHasCutCommand(buf)).toBe(true);
    expect(r48.columns).toBe(48);
    expect(r48.document.blocks.length).toBeGreaterThan(3);
  });

  it("selects the WPC1252 code page right after ESC @", () => {
    const buf = receiptToEscPos(formatTestReceipt(48));
    expect([...buf.subarray(2, 5)]).toEqual([0x1b, 0x74, 16]);
  });

  describe("printer text encoding (Windows-1252)", () => {
    it("keeps plain ASCII as it is", () => {
      expect(encodePrinterText("Hello, 12:30 PM")).toEqual(Buffer.from("Hello, 12:30 PM"));
    });
    it("encodes the middle dot used in slip headers", () => {
      expect([...encodePrinterText("Tue · 6 PM")]).toEqual([...Buffer.from("Tue ", "latin1"), 0xb7, ...Buffer.from(" 6 PM", "latin1")]);
    });
    it("encodes curly quotes, dashes and accents", () => {
      expect([...encodePrinterText("’“—é")]).toEqual([0x92, 0x93, 0x97, 0xe9]);
    });
    it("folds hearts and sparkles to asterisks and drops emoji", () => {
      expect(encodePrinterText("♥♥♥").toString("latin1")).toBe("***");
      expect(encodePrinterText("a🎁b✨c").toString("latin1")).toBe("abc");
    });
    it("replaces characters it cannot print with ?", () => {
      expect(encodePrinterText("日").toString("latin1")).toBe("?");
    });
    it("text() adds a line feed", () => {
      expect([...text("x")]).toEqual([0x78, 0x0a]);
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  dleEotCommand,
  mergeEscPosStatus,
  parsePaperRollStatus,
  parseRealtimePrinterStatus,
} from "./printer-status";

describe("ESC/POS DLE EOT status", () => {
  it("builds query commands", () => {
    expect([...dleEotCommand(1)]).toEqual([0x10, 0x04, 1]);
    expect([...dleEotCommand(4)]).toEqual([0x10, 0x04, 4]);
  });

  it("detects offline from printer status byte", () => {
    expect(parseRealtimePrinterStatus(0x00).offline).toBe(false);
    expect(parseRealtimePrinterStatus(0x08).offline).toBe(true);
  });

  it("detects paper states from roll sensor byte", () => {
    expect(parsePaperRollStatus(0x00)).toEqual({ paperOut: false, paperLow: false });
    expect(parsePaperRollStatus(0x0c)).toEqual({ paperOut: false, paperLow: true });
    expect(parsePaperRollStatus(0x03)).toEqual({ paperOut: true, paperLow: true });
  });

  it("merges status when both bytes present", () => {
    const s = mergeEscPosStatus(0x08, 0x03);
    expect(s.offline).toBe(true);
    expect(s.paperOut).toBe(true);
    expect(s.unsupported).toBe(false);
  });
});
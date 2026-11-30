import { describe, expect, it } from "vitest";
import { cut } from "./escpos";
import { escPosHasCutCommand, receiptToEscPos } from "./preview";
import { formatTestReceipt } from "./templates";

describe("ESC/POS", () => {
  it("includes cut command at end of receipt", () => {
    const r = formatTestReceipt(48);
    const buf = receiptToEscPos(r);
    expect(escPosHasCutCommand(buf)).toBe(true);
    expect(buf.subarray(buf.length - 3).equals(cut(false))).toBe(true);
  });

  it("test receipt uses configured columns", () => {
    const r48 = formatTestReceipt(48);
    const buf = receiptToEscPos(r48);
    expect(escPosHasCutCommand(buf)).toBe(true);
    expect(r48.columns).toBe(48);
    expect(r48.document.blocks.length).toBeGreaterThan(3);
  });
});
import { describe, expect, it } from "vitest";
import { decideNoteDelivery, effectiveHomeAway } from "./decide";

describe("decideNoteDelivery", () => {
  it("AUTO prints at home with printer hint", () => {
    expect(
      decideNoteDelivery({ recipientMode: "AUTO", recipientHomeAway: "HOME" }),
    ).toEqual({ print: true, pushKind: "printer_hint", notify: true });
  });

  it("AUTO away sends full content only", () => {
    expect(
      decideNoteDelivery({ recipientMode: "AUTO", recipientHomeAway: "AWAY" }),
    ).toEqual({ print: false, pushKind: "full_content", notify: true });
  });

  it("sender force print overrides away", () => {
    expect(
      decideNoteDelivery({
        recipientMode: "AUTO",
        recipientHomeAway: "AWAY",
        senderOverride: "FORCE_PRINT",
      }),
    ).toMatchObject({ print: true, pushKind: "printer_hint" });
  });

  it("sender phone only skips print", () => {
    expect(
      decideNoteDelivery({
        recipientMode: "PRINT_NOTIFY",
        recipientHomeAway: "HOME",
        senderOverride: "PHONE_ONLY",
      }),
    ).toEqual({ print: false, pushKind: "full_content", notify: true });
  });
});

describe("effectiveHomeAway", () => {
  const now = new Date("2026-11-30T12:00:00Z");

  it("uses fresh home heartbeat", () => {
    expect(
      effectiveHomeAway({
        detectedHome: false,
        manualHomeAway: null,
        manualUntil: null,
        staleMinutes: 15,
        lastHomeHeartbeatAt: new Date("2026-11-30T11:50:00Z"),
        now,
      }),
    ).toBe("HOME");
  });

  it("manual override wins when active", () => {
    expect(
      effectiveHomeAway({
        detectedHome: true,
        manualHomeAway: "AWAY",
        manualUntil: new Date("2026-11-30T13:00:00Z"),
        staleMinutes: 15,
        lastHomeHeartbeatAt: new Date("2026-11-30T11:55:00Z"),
        now,
      }),
    ).toBe("AWAY");
  });
});
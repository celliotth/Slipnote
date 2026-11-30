import { describe, expect, it } from "vitest";
import { evaluateSurpriseAccess } from "./access";

const base = {
  accessMode: "LINK_ANYONE" as const,
  recipientId: null,
  unlockAt: null,
  expiresAt: null,
  oneTimeView: false,
  openCount: 0,
  revokedAt: null,
  viewerUserId: null,
  now: new Date("2026-12-01T12:00:00Z"),
};

describe("evaluateSurpriseAccess", () => {
  it("blocks until unlock time", () => {
    const r = evaluateSurpriseAccess({
      ...base,
      unlockAt: new Date("2026-12-01T18:00:00Z"),
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toBe("locked");
  });

  it("allows after unlock", () => {
    const r = evaluateSurpriseAccess({
      ...base,
      unlockAt: new Date("2026-12-01T08:00:00Z"),
    });
    expect(r.allowed).toBe(true);
  });

  it("requires recipient login", () => {
    const r = evaluateSurpriseAccess({
      ...base,
      accessMode: "RECIPIENT_ONLY",
      recipientId: "user-a",
      viewerUserId: null,
    });
    expect(r).toEqual({ allowed: false, reason: "recipient_required" });
  });

  it("rejects wrong recipient", () => {
    const r = evaluateSurpriseAccess({
      ...base,
      accessMode: "RECIPIENT_ONLY",
      recipientId: "user-a",
      viewerUserId: "user-b",
    });
    expect(r).toEqual({ allowed: false, reason: "wrong_recipient" });
  });

  it("enforces one-time view", () => {
    const r = evaluateSurpriseAccess({ ...base, oneTimeView: true, openCount: 1 });
    expect(r).toEqual({ allowed: false, reason: "consumed" });
  });
});
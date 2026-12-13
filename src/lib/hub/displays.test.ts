import { describe, expect, it } from "vitest";
import { hashDisplayToken, looksLikeDisplayToken, newDisplayToken } from "./displays";

describe("hub display tokens", () => {
  it("are long, URL-safe and hashed", () => {
    const t = newDisplayToken();
    expect(looksLikeDisplayToken(t)).toBe(true);
    expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(hashDisplayToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDisplayToken(t)).not.toBe(hashDisplayToken(newDisplayToken()));
  });

  it("rejects anything that isn't a token", () => {
    expect(looksLikeDisplayToken("short")).toBe(false);
    expect(looksLikeDisplayToken("../../etc/passwd/aaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });
});

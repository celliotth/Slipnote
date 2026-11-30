import { describe, expect, it } from "vitest";
import {
  generateSurpriseTokenPlain,
  isSurpriseTokenPlain,
  surpriseTokenLookup,
} from "./token";

describe("surprise tokens", () => {
  it("generates 128-bit tokens with stable lookup", () => {
    const a = generateSurpriseTokenPlain();
    const b = generateSurpriseTokenPlain();
    expect(a).not.toBe(b);
    expect(isSurpriseTokenPlain(a)).toBe(true);
    expect(surpriseTokenLookup(a)).toHaveLength(64);
    expect(surpriseTokenLookup(a)).toBe(surpriseTokenLookup(a));
  });

  it("rejects malformed tokens", () => {
    expect(() => surpriseTokenLookup("bad")).toThrow();
  });
});
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password auth", () => {
  it("hashes and verifies", async () => {
    const hash = await hashPassword("slipnote-secret");
    expect(hash).not.toContain("slipnote-secret");
    expect(await verifyPassword("slipnote-secret", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });
});
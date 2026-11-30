import { describe, expect, it } from "vitest";
import { hashPassword } from "../auth/password";
import { verifyChildPin } from "./pin-gate";

describe("child PIN gate", () => {
  it("allows when no pin set", async () => {
    expect(await verifyChildPin(null, undefined)).toBe(true);
  });

  it("verifies pin when hash set", async () => {
    const hash = await hashPassword("1234");
    expect(await verifyChildPin(hash, "1234")).toBe(true);
    expect(await verifyChildPin(hash, "9999")).toBe(false);
  });
});
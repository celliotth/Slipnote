import { describe, expect, it } from "vitest";
import { scanSubnet9100 } from "./subnet-scan";

describe("subnet scan", () => {
  it("returns array (may be empty in CI)", async () => {
    const hosts = await scanSubnet9100("127.0.0");
    expect(Array.isArray(hosts)).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
import { emailAllowed } from "./allowlist";

describe("inbound allowlist", () => {
  it("matches listed email", () => {
    expect(emailAllowed("owner@home.local", "owner@home.local")).toBe(true);
    expect(emailAllowed("owner@home.local", "stranger@x.com")).toBe(false);
  });
});
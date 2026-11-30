import { describe, expect, it } from "vitest";
import { inboundRateLimited } from "./rate-limit";

describe("inbound rate limit", () => {
  it("blocks after max", () => {
    const k = `t-${Math.random()}`;
    for (let i = 0; i < 20; i++) expect(inboundRateLimited(k, 20)).toBe(false);
    expect(inboundRateLimited(k, 20)).toBe(true);
  });
});
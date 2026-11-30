import { describe, expect, it } from "vitest";
import { healthChanged } from "./health-transitions";

describe("printer health transitions", () => {
  it("detects offline change", () => {
    expect(
      healthChanged(
        { offline: false, paperOut: false, paperLow: false },
        { offline: true, paperOut: false, paperLow: false },
      ),
    ).toBe(true);
  });

  it("ignores unchanged snapshot", () => {
    const s = { offline: false, paperOut: false, paperLow: false };
    expect(healthChanged(s, s)).toBe(false);
  });
});
import { describe, expect, it } from "vitest";
import { MAX_TRIES, describeDelay, stateAfterFailure } from "./retry-policy";

describe("print retry policy", () => {
  const now = new Date("2026-12-02T10:00:00.000Z");

  it("allows three tries in total", () => {
    expect(MAX_TRIES).toBe(3);
  });

  it("retries after 1 minute following the first failure", () => {
    const s = stateAfterFailure(1, now);
    expect(s.status).toBe("FAILED");
    if (s.status === "FAILED") {
      expect(s.nextAttemptAt.toISOString()).toBe("2026-12-02T10:01:00.000Z");
      expect(describeDelay(s.retryInMs)).toBe("1 minute");
    }
  });

  it("retries after 3 minutes following the second failure", () => {
    const s = stateAfterFailure(2, now);
    expect(s.status).toBe("FAILED");
    if (s.status === "FAILED") {
      expect(s.nextAttemptAt.toISOString()).toBe("2026-12-02T10:03:00.000Z");
      expect(describeDelay(s.retryInMs)).toBe("3 minutes");
    }
  });

  it("holds the slip after the third failure, with nothing scheduled", () => {
    expect(stateAfterFailure(3, now)).toEqual({ status: "HELD", nextAttemptAt: null });
    expect(stateAfterFailure(9, now)).toEqual({ status: "HELD", nextAttemptAt: null });
  });
});

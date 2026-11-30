import { describe, expect, it } from "vitest";
import { calendarSourceWhereVisibleToUser } from "./visibility";

describe("calendar visibility filters", () => {
  it("includes shared and own private sources", () => {
    const where = calendarSourceWhereVisibleToUser("hh", "user-a");
    expect(where).toEqual({
      householdId: "hh",
      OR: [
        { visibility: "SHARED" },
        { visibility: "PRIVATE", userId: "user-a" },
      ],
    });
  });
});
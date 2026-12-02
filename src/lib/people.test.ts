import { describe, expect, it } from "vitest";
import { generateTempPassword, normalizeLogin, validateLogin, wouldLeaveNoAdmin } from "./people";

const people = [
  { id: "a", role: "ADMIN" as const },
  { id: "b", role: "MEMBER" as const },
];

describe("people helpers", () => {
  it("temporary passwords are 16 easy-to-type characters and different each time", () => {
    const a = generateTempPassword();
    const b = generateTempPassword();
    expect(a).toMatch(/^[A-HJ-NP-Za-km-z2-9]{16}$/);
    expect(a).not.toBe(b);
    // no look-alike characters, across many samples
    for (let i = 0; i < 200; i++) expect(generateTempPassword()).not.toMatch(/[0O1lI_-]/);
  });

  it("normalizes sign-in names", () => {
    expect(normalizeLogin("  Sam@Home ")).toBe("sam@home");
  });

  it("accepts short names and non-email logins, rejects spaces and bad lengths", () => {
    expect(validateLogin("sam")).toBeNull();
    expect(validateLogin("sam@home")).toBeNull();
    expect(validateLogin("a")).not.toBeNull();
    expect(validateLogin("sam smith")).not.toBeNull();
    expect(validateLogin("x".repeat(81))).not.toBeNull();
  });

  it("blocks removing or demoting the last admin", () => {
    expect(wouldLeaveNoAdmin(people, "a", { remove: true })).toBe(true);
    expect(wouldLeaveNoAdmin(people, "a", { role: "MEMBER" })).toBe(true);
  });

  it("allows changes that leave an admin", () => {
    expect(wouldLeaveNoAdmin(people, "b", { remove: true })).toBe(false);
    expect(wouldLeaveNoAdmin(people, "b", { role: "ADMIN" })).toBe(false);
    expect(wouldLeaveNoAdmin([...people, { id: "c", role: "ADMIN" as const }], "a", { remove: true })).toBe(false);
  });
});

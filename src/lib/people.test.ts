import { describe, expect, it } from "vitest";
import { generatePin, generateTempPassword, normalizeLogin, validateLogin, validatePin, validateSecret, wouldLeaveNoAdmin } from "./people";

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

  describe("PINs", () => {
    it("accepts 4 to 8 digits", () => {
      for (const ok of ["4829", "73915", "602841", "9047251", "37150826"]) expect(validatePin(ok)).toBeNull();
    });
    it("rejects wrong lengths and non-digits", () => {
      for (const bad of ["123", "123456789", "48a9", "48 29", "", "4829.1"]) expect(validatePin(bad)).not.toBeNull();
    });
    it("rejects obvious PINs", () => {
      for (const bad of ["0000", "1111", "999999", "1234", "4321", "123456", "98765432", "2345"]) {
        expect(validatePin(bad)).not.toBeNull();
      }
    });
    it("generated PINs are 6 digits and pass the rules", () => {
      for (let i = 0; i < 300; i++) {
        const p = generatePin();
        expect(p).toMatch(/^\d{6}$/);
        expect(validatePin(p)).toBeNull();
      }
    });
    it("passwords still need 12+ characters; PINs do not", () => {
      expect(validateSecret("PASSWORD", "short")).not.toBeNull();
      expect(validateSecret("PASSWORD", "a-long-enough-password")).toBeNull();
      expect(validateSecret("PIN", "4829")).toBeNull();
      expect(validateSecret("PIN", "a-long-enough-password")).not.toBeNull();
    });
  });
});

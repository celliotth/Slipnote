import { describe, expect, it } from "vitest";
import { generateApiTokenPlain, hashApiToken, verifyApiToken, parseScopes } from "./token";

describe("api tokens", () => {
  it("hashes and verifies", async () => {
    const plain = generateApiTokenPlain();
    const hash = await hashApiToken(plain);
    expect(await verifyApiToken(plain, hash)).toBe(true);
    expect(await verifyApiToken("bad", hash)).toBe(false);
  });

  it("parses scopes", () => {
    expect(parseScopes("print_note, print_today").has("print_note")).toBe(true);
  });
});
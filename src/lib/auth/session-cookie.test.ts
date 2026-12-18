import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("@/config/app", () => ({ appConfig: { sessionSecret: "test-secret-test-secret-test-secret" } }));

const { secureCookieFor } = await import("./session");

describe("secureCookieFor", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is Secure only for https visits, so the same server works on http at home", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SLIPNOTE_PUBLIC_URL", "https://home.example.com");
    vi.stubEnv("SLIPNOTE_COOKIE_SECURE", "");
    // At home on plain http: no proxy header, a LAN address.
    expect(secureCookieFor(null, "192.168.12.232:43123")).toBe(false);
    // Through a tunnel or proxy that says https.
    expect(secureCookieFor("https", "home.example.com")).toBe(true);
    expect(secureCookieFor("http", "home.example.com")).toBe(false);
    // Directly on the https public address.
    expect(secureCookieFor(null, "home.example.com")).toBe(true);
  });

  it("follows SLIPNOTE_COOKIE_SECURE when set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SLIPNOTE_COOKIE_SECURE", "false");
    expect(secureCookieFor("https", "x")).toBe(false);
    vi.stubEnv("SLIPNOTE_COOKIE_SECURE", "true");
    expect(secureCookieFor(null, "192.168.1.2")).toBe(true);
  });
});

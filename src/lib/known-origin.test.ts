import { describe, expect, it } from "vitest";
import { originFromHeaders } from "./known-origin";

const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

describe("originFromHeaders", () => {
  it("builds the address from the Host header", () => {
    expect(originFromHeaders(h({ host: "192.168.12.232:43123" }))).toBe("http://192.168.12.232:43123");
    expect(originFromHeaders(h({ host: "slipnote.local:43123" }))).toBe("http://slipnote.local:43123");
  });
  it("prefers forwarded headers (tunnels and proxies)", () => {
    expect(originFromHeaders(h({ host: "127.0.0.1:43123", "x-forwarded-host": "slip.example.com", "x-forwarded-proto": "https" }))).toBe(
      "https://slip.example.com",
    );
  });
  it("ignores loopback and internal hosts, which no phone can open", () => {
    for (const host of ["localhost:43123", "127.0.0.1:43123", "0.0.0.0:43123", "[::1]:43123"]) {
      expect(originFromHeaders(h({ host }))).toBeNull();
    }
  });
  it("ignores odd protocols and missing hosts", () => {
    expect(originFromHeaders(h({ host: "a.b", "x-forwarded-proto": "javascript" }))).toBeNull();
    expect(originFromHeaders(h({}))).toBeNull();
  });
});

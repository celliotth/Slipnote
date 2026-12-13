import { describe, expect, it } from "vitest";
import { serverOrigin } from "./server-origin";

const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("Pi setup address", () => {
  it("uses the address the Pi asked on", () => {
    expect(serverOrigin(req("http://192.168.1.20:43123/pi", { host: "192.168.1.20:43123" }))).toBe("http://192.168.1.20:43123");
    expect(serverOrigin(req("http://x/pi", { host: "x", "x-forwarded-proto": "https", "x-forwarded-host": "slipnote.example.com" }))).toBe(
      "https://slipnote.example.com",
    );
  });

  it("refuses anything that could break out of the script", () => {
    expect(serverOrigin(req("http://x/pi", { host: 'evil"; rm -rf /' }))).toBe(null);
    expect(serverOrigin(req("http://x/pi", { host: "a$(id)b" }))).toBe(null);
    expect(serverOrigin(req("http://x/pi", { host: "x", "x-forwarded-proto": "javascript" }))).toBe(null);
  });
});

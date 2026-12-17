import { describe, expect, it } from "vitest";
import { isLoopbackOrLinkLocal, isNonPublicIp, normalizeIp } from "./ip";

describe("normalizeIp", () => {
  it("turns IPv4 written inside IPv6 back into IPv4", () => {
    expect(normalizeIp("[::ffff:127.0.0.1]")).toBe("127.0.0.1");
    expect(normalizeIp("::FFFF:7f00:1")).toBe("127.0.0.1");
    expect(normalizeIp("0:0:0:0:0:ffff:a9fe:a9fe")).toBe("169.254.169.254");
  });

  it("leaves other addresses in one spelling", () => {
    expect(normalizeIp("2001:DB8:0:0::1")).toBe("2001:db8::1");
    expect(normalizeIp(" 10.0.0.1 ")).toBe("10.0.0.1");
  });
});

describe("isLoopbackOrLinkLocal", () => {
  it("covers the whole loopback and link-local ranges, however they are written", () => {
    for (const ip of ["127.0.0.1", "127.255.0.9", "0.0.0.0", "169.254.169.254", "::1", "::", "fe80::1", "febf::1", "::ffff:127.0.0.2"]) {
      expect(isLoopbackOrLinkLocal(ip), ip).toBe(true);
    }
    for (const ip of ["192.168.1.10", "8.8.8.8", "fec0::1", "2001:db8::1"]) {
      expect(isLoopbackOrLinkLocal(ip), ip).toBe(false);
    }
  });
});

describe("isNonPublicIp", () => {
  it("blocks home, carrier, reserved and mapped addresses", () => {
    for (const ip of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.5", "100.64.0.1", "198.18.0.1", "224.0.0.1", "::ffff:10.0.0.1", "fd00::1", "ff02::1", "64:ff9b::a00:1"]) {
      expect(isNonPublicIp(ip), ip).toBe(true);
    }
  });

  it("allows public addresses", () => {
    for (const ip of ["8.8.8.8", "172.32.0.1", "1.1.1.1", "2606:4700:4700::1111"]) {
      expect(isNonPublicIp(ip), ip).toBe(false);
    }
  });

  it("treats something that isn't an address as not public", () => {
    expect(isNonPublicIp("example.com")).toBe(true);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [{ address: host === "inside.example" ? "192.168.1.5" : "93.184.216.34", family: 4 }]),
}));

vi.mock("@/lib/net/guarded-fetch", () => ({
  guardedFetch: (url: string, init: RequestInit) => fetch(url, init),
  isBlockedAddressError: () => false,
}));

const { fetchPublicPdf } = await import("./ics-fetch");

describe("fetchPublicPdf", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows a redirect to a public host and returns the bytes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://cdn.example/cal.pdf" } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const data = await fetchPublicPdf("https://school.example/cal", 1000);
    expect(String.fromCharCode(...data)).toBe("%PDF-");
    expect(fetchMock.mock.calls[1]![0]).toBe("https://cdn.example/cal.pdf");
  });

  it("refuses a redirect to a private address", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "https://inside.example/x.pdf" } })));
    await expect(fetchPublicPdf("https://school.example/cal", 1000)).rejects.toThrow(/private/);
  });

  it("refuses a file that is too big", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(new Uint8Array(2000), { status: 200 })));
    await expect(fetchPublicPdf("https://school.example/cal", 1000)).rejects.toThrow(/too big/);
  });
});

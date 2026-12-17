import { afterEach, describe, expect, it, vi } from "vitest";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", () => ({ lookup, default: { lookup } }));

import { TransientFeedError, fetchIcsBody } from "./ics-fetch";

const dnsError = (code: string) => Object.assign(new Error(`getaddrinfo ${code} cal.example.com`), { code });

describe("fetchIcsBody when the calendar's name can't be looked up", () => {
  afterEach(() => lookup.mockReset());

  it("treats a DNS hiccup as passing, so the calendar is still saved", async () => {
    lookup.mockRejectedValue(dnsError("EAI_AGAIN"));
    await expect(fetchIcsBody("https://cal.example.com/feed.ics")).rejects.toBeInstanceOf(TransientFeedError);
  });

  it("says a name that doesn't exist is a wrong link", async () => {
    lookup.mockRejectedValue(dnsError("ENOTFOUND"));
    const err = await fetchIcsBody("https://cal.example.com/feed.ics").catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(TransientFeedError);
    expect((err as Error).message).toMatch(/doesn't exist/);
  });

  it("still refuses a name that points at the home network", async () => {
    lookup.mockResolvedValue([{ address: "192.168.1.10", family: 4 }]);
    const err = await fetchIcsBody("https://cal.example.com/feed.ics").catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(TransientFeedError);
    expect((err as Error).message).toMatch(/private/);
  });
});

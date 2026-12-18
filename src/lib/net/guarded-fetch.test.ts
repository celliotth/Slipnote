import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { guardedFetch, isBlockedAddressError } from "./guarded-fetch";
import { isLoopbackOrLinkLocal } from "./ip";

let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((_req, res) => res.end("hello"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("guardedFetch", () => {
  it("refuses a name that looks up to a blocked address", async () => {
    const err = await guardedFetch(`http://localhost:${port}/`, {}, isLoopbackOrLinkLocal).catch((e: unknown) => e);
    expect(isBlockedAddressError(err)).toBe(true);
  });

  it("refuses a blocked address written out, in any spelling", async () => {
    for (const host of ["127.0.0.1", "[::ffff:127.0.0.1]"]) {
      const err = await guardedFetch(`http://${host}:${port}/`, {}, isLoopbackOrLinkLocal).catch((e: unknown) => e);
      expect(isBlockedAddressError(err), host).toBe(true);
    }
  });

  it("connects when the rule allows the address", async () => {
    const res = await guardedFetch(`http://localhost:${port}/`, {}, () => false);
    expect(await res.text()).toBe("hello");
  });
});

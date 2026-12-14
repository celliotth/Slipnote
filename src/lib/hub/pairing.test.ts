import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };
const tables = vi.hoisted(() => ({ pairings: [] as Row[], displays: [] as Row[] }));

vi.mock("@/lib/db", () => {
  let n = 0;
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === "object" && !(v instanceof Date) && "lt" in v) return (row[k] as Date) < (v as { lt: Date }).lt;
      if (v && typeof v === "object" && !(v instanceof Date) && "in" in v) return (v as { in: unknown[] }).in.includes(row[k]);
      return row[k] === v || (v === null && row[k] == null);
    });
  const table = (list: () => Row[], set: (rows: Row[]) => void, unique: string[]) => ({
    findUnique: async ({ where }: { where: Record<string, unknown> }) => list().find((r) => matches(r, where)) ?? null,
    findFirstOrThrow: async ({ where }: { where: Record<string, unknown> }) => {
      const row = list().find((r) => matches(r, where));
      if (!row) throw new Error("not found");
      return row;
    },
    findMany: async ({ where = {}, take }: { where?: Record<string, unknown>; take?: number }) =>
      list()
        .filter((r) => matches(r, where))
        .sort((a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime())
        .slice(0, take),
    count: async ({ where = {} }: { where?: Record<string, unknown> } = {}) => list().filter((r) => matches(r, where)).length,
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const before = list().length;
      set(list().filter((r) => !matches(r, where)));
      return { count: before - list().length };
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const hit = list().filter((r) => matches(r, where));
      for (const r of hit) Object.assign(r, data);
      return { count: hit.length };
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      for (const u of unique) if (list().some((r) => r[u] === data[u])) throw new Error("unique");
      const row = { id: `id${++n}`, createdAt: new Date(Date.now() + n), ...data } as Row;
      list().push(row);
      return row;
    },
  });
  const hubPairing = table(() => tables.pairings, (r) => (tables.pairings = r), ["code", "secretHash"]);
  const hubDisplay = table(() => tables.displays, (r) => (tables.displays = r), ["tokenHash"]);
  const prisma = { hubPairing, hubDisplay, $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma) };
  return { prisma };
});

process.env.SLIPNOTE_SESSION_SECRET ??= "test-secret-for-pairing-0123456789";

import { hashDisplayToken } from "./displays";
import {
  PAIR_ALPHABET,
  checkPairing,
  claimPairing,
  formatPairCode,
  makeLimiter,
  newPairCode,
  normalizePairCode,
  startPairing,
} from "./pairing";

describe("screen pairing codes", () => {
  it("only uses letters and digits that can't be confused", () => {
    for (const ch of "IL O01") expect(PAIR_ALPHABET).not.toContain(ch);
    for (let i = 0; i < 200; i++) {
      const c = newPairCode();
      expect(c).toHaveLength(6);
      expect([...c].every((ch) => PAIR_ALPHABET.includes(ch))).toBe(true);
    }
  });

  it("accepts the code however it's typed", () => {
    expect(normalizePairCode("k7q 4pm")).toBe("K7Q4PM");
    expect(normalizePairCode("K7Q-4PM")).toBe("K7Q4PM");
    expect(normalizePairCode("K7Q - 4PM")).toBe("K7Q4PM");
    expect(normalizePairCode(" k7q4pm ")).toBe("K7Q4PM");
    expect(normalizePairCode("K7Q4P")).toBe(null);
    expect(normalizePairCode("K7Q4P0")).toBe(null);
  });

  it("shows it in two halves", () => {
    expect(formatPairCode("K7Q4PM")).toBe("K7Q 4PM");
  });

  it("limits how often one place can ask", () => {
    const allow = makeLimiter(2, 1000);
    expect(allow("a", 0)).toBe(true);
    expect(allow("a", 10)).toBe(true);
    expect(allow("a", 20)).toBe(false);
    expect(allow("b", 20)).toBe(true);
    expect(allow("a", 1500)).toBe(true);
  });

  it("forgets the oldest places first instead of everyone at once", () => {
    const allow = makeLimiter(1, 1000, 2);
    expect(allow("a", 0)).toBe(true);
    expect(allow("b", 0)).toBe(true);
    expect(allow("b", 1)).toBe(false);
    expect(allow("c", 1)).toBe(true); // pushes out "a", the oldest
    expect(allow("b", 2)).toBe(false); // "b" is still remembered
  });
});

describe("connecting a screen", () => {
  beforeEach(() => {
    tables.pairings = [];
    tables.displays = [];
  });

  it("hands the screen a link secret made by the server", async () => {
    const start = await startPairing();
    if (!start.ok) throw new Error(start.message);
    expect(await checkPairing(start.secret)).toMatchObject({ state: "waiting", code: start.code });

    const claim = await claimPairing("house1", formatPairCode(start.code).toLowerCase(), "Kitchen");
    expect(claim).toMatchObject({ ok: true, display: { name: "Kitchen" } });

    const done = await checkPairing(start.secret);
    if (done.state !== "paired") throw new Error("not paired");
    expect(done.token).not.toBe(start.secret);
    expect(tables.displays[0]).toMatchObject({ householdId: "house1", tokenHash: hashDisplayToken(done.token) });
    // Nothing stored lets anyone read the link secret back.
    expect(JSON.stringify(tables)).not.toContain(done.token);
    // Asking again (an answer got lost) gives the same link, not a second screen.
    expect(await checkPairing(start.secret)).toEqual(done);
    expect(tables.displays).toHaveLength(1);
  });

  it("reconnects an existing screen: same screen, new link, old link stops working", async () => {
    const first = await startPairing();
    if (!first.ok) throw new Error(first.message);
    const made = await claimPairing("house1", first.code, "Kitchen");
    if (!made.ok) throw new Error(made.message);
    const oldHash = tables.displays[0]!.tokenHash;

    const again = await startPairing();
    if (!again.ok) throw new Error(again.message);
    expect(await claimPairing("house2", again.code, "x", new Date(), made.display.id)).toMatchObject({ ok: false, status: 404 });
    const again2 = await startPairing();
    if (!again2.ok) throw new Error(again2.message);
    expect(await claimPairing("house1", again2.code, "ignored", new Date(), made.display.id)).toMatchObject({
      ok: true,
      display: { id: made.display.id, name: "Kitchen" },
    });
    const done = await checkPairing(again2.secret);
    if (done.state !== "paired") throw new Error("not paired");
    expect(tables.displays).toHaveLength(1);
    expect(tables.displays[0]!.tokenHash).toBe(hashDisplayToken(done.token));
    expect(tables.displays[0]!.tokenHash).not.toBe(oldHash);
  });

  it("lets a code be used only once", async () => {
    const start = await startPairing();
    if (!start.ok) throw new Error(start.message);
    expect((await claimPairing("house1", start.code, "TV")).ok).toBe(true);
    expect(await claimPairing("house2", start.code, "TV")).toMatchObject({ ok: false, status: 404 });
    expect(tables.displays).toHaveLength(1);
  });

  it("makes room by dropping the oldest unused codes instead of refusing new screens", async () => {
    const first = await startPairing();
    const claimed = await startPairing();
    if (!first.ok || !claimed.ok) throw new Error("no code");
    expect((await claimPairing("house1", claimed.code, "TV")).ok).toBe(true);
    for (let i = 0; i < 520; i++) expect((await startPairing()).ok).toBe(true);
    expect(tables.pairings.length).toBeLessThanOrEqual(500);
    expect(await checkPairing(first.secret)).toEqual({ state: "expired" });
    // A screen whose code was already typed keeps its place until it collects its link.
    expect((await checkPairing(claimed.secret)).state).toBe("paired");
  });

  it("refuses expired codes and unknown secrets", async () => {
    const t0 = new Date("2026-12-13T10:00:00Z");
    const start = await startPairing(t0);
    if (!start.ok) throw new Error(start.message);
    const later = new Date(t0.getTime() + 31 * 60_000);
    expect(await claimPairing("house1", start.code, "TV", later)).toMatchObject({ ok: false, status: 404 });
    expect(await checkPairing(start.secret, later)).toEqual({ state: "expired" });
    expect(await checkPairing("A".repeat(32))).toEqual({ state: "expired" });
    expect(await claimPairing("house1", "nope", "TV")).toMatchObject({ ok: false, status: 400 });
  });
});

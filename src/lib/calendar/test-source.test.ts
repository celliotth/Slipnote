import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.SLIPNOTE_SESSION_SECRET = "unit-test-secret-unit-test-secret";

const events: { sourceId: string; uid: string; startAt: Date; endAt: Date }[] = [];
const source = { id: "s1", userId: "u1", type: "ICS", label: "Family", syncError: null as string | null, secretCiphertext: "", user: { household: { timeZone: "America/Chicago" } } };

vi.mock("@/lib/db", () => ({
  prisma: {
    calendarSource: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => (where.id === "s1" && where.userId === "u1" ? source : null)),
      findUnique: vi.fn(async () => source),
      update: vi.fn(async ({ data }: { data: { syncError?: string | null } }) => {
        if ("syncError" in data) source.syncError = data.syncError ?? null;
        return source;
      }),
    },
    calendarEventCache: {
      deleteMany: vi.fn(async () => ({ count: 0 })),
      upsert: vi.fn(async ({ create }: { create: { sourceId: string; externalUid: string; startAt: Date; endAt: Date } }) => {
        events.push({ sourceId: create.sourceId, uid: create.externalUid, startAt: create.startAt, endAt: create.endAt });
      }),
      count: vi.fn(async ({ where }: { where: { endAt?: { gt: Date }; startAt?: { lt: Date } } }) =>
        events.filter((e) => (!where.endAt || e.endAt > where.endAt.gt) && (!where.startAt || e.startAt < where.startAt.lt)).length,
      ),
    },
  },
}));
vi.mock("./ics-fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ics-fetch")>()),
  assertSafeIcsUrl: async (u: string) => new URL(u),
  fetchIcsBody: async () => FEED,
  fetchPublicLink: async (u: string) => ({ res: await fetch(u), url: new URL(u) }),
}));

const NOW = new Date("2026-12-02T15:00:00Z"); // 9am Wednesday in Chicago
const ev = (uid: string, s: string, e: string, t: string) => ["BEGIN:VEVENT", `UID:${uid}`, `DTSTART:${s}`, `DTEND:${e}`, `SUMMARY:${t}`, "END:VEVENT"].join("\r\n");
let FEED = "";

beforeEach(() => {
  events.length = 0;
  source.syncError = null;
});

describe("testCalendarSource", () => {
  it("downloads, stores and reports what is on", async () => {
    FEED = ["BEGIN:VCALENDAR", "VERSION:2.0", ev("a", "20261202T180000Z", "20261202T190000Z", "Soccer"), ev("b", "20261204T150000Z", "20261204T160000Z", "Dentist"), "END:VCALENDAR"].join("\r\n");
    const { testCalendarSource, encryptIcsSecret } = await import("./sync");
    source.secretCiphertext = encryptIcsSecret("https://example.test/basic.ics");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(FEED, { status: 200 })));
    const r = await testCalendarSource("s1", "u1", NOW);
    expect(r?.ok).toBe(true);
    expect(r?.headline).toBe("Working. 1 event today.");
    expect(r?.upcoming.map((u) => u.title)).toEqual(["Soccer", "Dentist"]);
    expect(r?.lines.join(" ")).toMatch(/answered 200/);
    expect(r?.lines.join(" ")).toMatch(/Saved 2 upcoming events/);
  });

  it("explains a link that returns a web page", async () => {
    const { testCalendarSource, encryptIcsSecret } = await import("./sync");
    source.secretCiphertext = encryptIcsSecret("https://example.test/basic.ics");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>sign in</html>", { status: 200 })));
    const r = await testCalendarSource("s1", "u1", NOW);
    expect(r?.ok).toBe(false);
    expect(r?.headline).toMatch(/did not return a calendar/);
    expect(r?.hint).toMatch(/Secret address in iCal format/);
  });

  it("explains a 404", async () => {
    const { testCalendarSource, encryptIcsSecret } = await import("./sync");
    source.secretCiphertext = encryptIcsSecret("https://example.test/basic.ics");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    const r = await testCalendarSource("s1", "u1", NOW);
    expect(r?.ok).toBe(false);
    expect(r?.headline).toMatch(/404/);
    expect(r?.hint).toMatch(/not found/);
  });

  it("will not test someone else's calendar", async () => {
    const { testCalendarSource } = await import("./sync");
    expect(await testCalendarSource("s1", "other", NOW)).toBeNull();
  });
});

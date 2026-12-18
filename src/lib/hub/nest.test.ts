import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  updates: [] as Array<Record<string, unknown>>,
  wheres: [] as Array<Record<string, unknown>>,
  current: null as Record<string, unknown> | null,
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    hubNest: {
      update: async ({ data }: { data: Record<string, unknown> }) => {
        db.updates.push(data);
        return data;
      },
      findUnique: async () => db.current,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        db.updates.push(data);
        db.wheres.push(where);
        return { count: 1 };
      },
    },
  },
}));

process.env.SLIPNOTE_SESSION_SECRET ??= "test-secret-for-nest-0123456789";

import { encryptAtRest } from "@/lib/crypto/secrets";
import {
  codeFromPasted,
  nestAuthUrl,
  newerDoorEvent,
  parseNestEvent,
  pickDoorbell,
  pullNestEvents,
  saveTokens,
  setUpNestEvents,
  withNestCleanup,
  type NestRow,
} from "./nest";

const DEVICE = "enterprises/p1/devices/bell";

function row(extra: Partial<NestRow> = {}): NestRow {
  return {
    householdId: "h1",
    clientId: "123-abc.apps.googleusercontent.com",
    clientSecretCiphertext: encryptAtRest("shh"),
    projectId: "1a2b3c4d-5e6f-4a1b-9c8d-0123456789ab",
    cloudProjectId: "slipnote-home",
    tokenCiphertext: saveTokens({ accessToken: "at", refreshToken: "rt", expiryDate: Date.now() + 3_600_000 }),
    deviceName: DEVICE,
    deviceLabel: "Front door",
    webrtc: true,
    topic: "",
    subscription: "projects/slipnote-home/subscriptions/slipnote-doorbell",
    lastEventId: "",
    lastEventType: "",
    lastEventAt: null,
    lastError: "",
    generation: 0,
    updatedAt: new Date(),
    ...extra,
  };
}

function msg(events: Record<string, object>, timestamp = new Date().toISOString(), name = DEVICE) {
  return { eventId: "e1", timestamp, resourceUpdate: { name, events } };
}

describe("Nest doorbell", () => {
  beforeEach(() => {
    db.updates = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("builds Google's sign-in link for the doorbell", () => {
    const url = new URL(nestAuthUrl(row()));
    expect(url.origin + url.pathname).toBe("https://nestservices.google.com/partnerconnections/1a2b3c4d-5e6f-4a1b-9c8d-0123456789ab/auth");
    expect(url.searchParams.get("redirect_uri")).toBe("https://www.google.com");
    expect(url.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/sdm.service");
    expect(url.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/pubsub");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(() => nestAuthUrl(row({ projectId: "" }))).toThrow(/Device Access/);
  });

  it("reads the code from whatever was pasted", () => {
    expect(codeFromPasted("https://www.google.com/?code=4/0Ab_CdEf-123456&scope=x")).toBe("4/0Ab_CdEf-123456");
    expect(codeFromPasted("www.google.com/?code=4/0Ab_CdEf-123456")).toBe("4/0Ab_CdEf-123456");
    expect(codeFromPasted("4/0Ab_CdEf-123456")).toBe("4/0Ab_CdEf-123456");
    expect(codeFromPasted("https://www.google.com/?error=access_denied")).toBeNull();
    expect(codeFromPasted("")).toBeNull();
    expect(codeFromPasted("<script>")).toBeNull();
  });

  it("finds the doorbell among the devices", () => {
    const cam = { name: "d/cam", type: "sdm.devices.types.CAMERA", traits: { "sdm.devices.traits.CameraLiveStream": { supportedProtocols: ["WEB_RTC"] } } };
    const bell = {
      name: "d/bell",
      type: "sdm.devices.types.DOORBELL",
      traits: { "sdm.devices.traits.CameraLiveStream": { supportedProtocols: ["WEB_RTC"] } },
      parentRelations: [{ displayName: "Porch" }],
    };
    expect(pickDoorbell([cam, bell])).toEqual({ name: "d/bell", label: "Porch", webrtc: true });
    expect(pickDoorbell([cam])?.name).toBe("d/cam");
    expect(pickDoorbell([{ name: "t", type: "sdm.devices.types.THERMOSTAT" }])).toBeNull();
  });

  it("turns Nest messages into alerts, ring first", () => {
    const both = parseNestEvent(
      msg({
        "sdm.devices.events.CameraMotion.Motion": { eventSessionId: "s1" },
        "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "s1" },
      }),
      DEVICE,
    );
    expect(both).toMatchObject({ id: "s1", type: "ring" });
    expect(parseNestEvent(msg({ "sdm.devices.events.CameraPerson.Person": { eventSessionId: "s2" } }), DEVICE)?.type).toBe("person");
    expect(parseNestEvent(msg({ "sdm.devices.events.CameraClipPreview.ClipPreview": {} }), DEVICE)).toBeNull();
    expect(parseNestEvent(msg({ "sdm.devices.events.DoorbellChime.Chime": {} }, undefined, "enterprises/p1/devices/other"), DEVICE)).toBeNull();
    expect(parseNestEvent({ relationUpdate: {} }, DEVICE)).toBeNull();
  });

  it("sets up the events topic and lets Nest publish to it", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes(":getIamPolicy")) return new Response(JSON.stringify({ etag: "E" }), { status: 200 });
      if (init.method === "PUT" && url.includes("/topics/")) return new Response("{}", { status: 409 });
      return new Response("{}", { status: 200 });
    });
    const r = await setUpNestEvents("slipnote-home", "at");
    expect(r).toEqual({ topic: "projects/slipnote-home/topics/slipnote-doorbell", subscription: "projects/slipnote-home/subscriptions/slipnote-doorbell" });
    const policy = calls.find((c) => c.url.endsWith(":setIamPolicy"))?.body as { policy: { bindings: Array<{ role: string; members: string[] }>; etag: string } };
    expect(policy.policy).toEqual({ version: 3, bindings: [{ role: "roles/pubsub.publisher", members: ["group:sdm-publisher@googlegroups.com"] }], etag: "E" });
    expect(calls.find((c) => c.method === "PUT" && c.url.includes("/subscriptions/"))?.body).toMatchObject({ topic: r.topic, expirationPolicy: {} });
  });

  it("keeps conditional publishers and refuses a taken subscription that reads another topic", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const conditional = { role: "roles/pubsub.publisher", members: ["user:a@example.com"], condition: { expression: "true" } };
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes(":getIamPolicy")) return new Response(JSON.stringify({ version: 3, etag: "E", bindings: [conditional] }), { status: 200 });
      if (init.method === "PUT") return new Response("{}", { status: 409 });
      if (url.includes("/subscriptions/")) return new Response(JSON.stringify({ topic: "projects/slipnote-home/topics/other" }), { status: 200 });
      return new Response("{}", { status: 200 });
    });
    await expect(setUpNestEvents("slipnote-home", "at")).rejects.toThrow(/different topic/);
    expect(calls.find((c) => c.url.includes(":getIamPolicy"))?.url).toContain("requestedPolicyVersion=3");
    const policy = calls.find((c) => c.url.endsWith(":setIamPolicy"))?.body as { policy: { bindings: unknown[] } };
    expect(policy.policy.bindings).toEqual([conditional, { role: "roles/pubsub.publisher", members: ["group:sdm-publisher@googlegroups.com"] }]);
  });

  it("pulls events, keeps the newest for this doorbell, and acknowledges them", async () => {
    const now = Date.now();
    const data = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
    const acked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith(":pull")) {
        return new Response(
          JSON.stringify({
            receivedMessages: [
              { ackId: "a1", message: { data: data(msg({ "sdm.devices.events.CameraMotion.Motion": { eventSessionId: "old" } }, new Date(now - 5000).toISOString())) } },
              { ackId: "a2", message: { data: data(msg({ "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "new" } }, new Date(now).toISOString())) } },
              { ackId: "a3", message: { data: "not json" } },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(":acknowledge")) acked.push(...(JSON.parse(String(init.body)) as { ackIds: string[] }).ackIds);
      return new Response("{}", { status: 200 });
    });
    db.current = row();
    db.updates.length = 0;
    await pullNestEvents(row());
    expect(acked).toEqual(["a1", "a2", "a3"]);
    expect(db.updates.at(-1)).toMatchObject({ lastEventId: "new", lastEventType: "ring" });
    // Saved only to the connection that pulled: a sign-in or disconnect meanwhile moves the generation.
    expect(db.wheres.at(-1)).toEqual({ householdId: "h1", generation: 0 });
  });

  it("leaves events unacknowledged when the doorbell was signed in again during the pull", async () => {
    const data = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
    const acked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith(":pull")) {
        return new Response(
          JSON.stringify({
            receivedMessages: [{ ackId: "b1", message: { data: data(msg({ "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "s9" } })) } }],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(":acknowledge")) acked.push(...(JSON.parse(String(init.body)) as { ackIds: string[] }).ackIds);
      return new Response("{}", { status: 200 });
    });
    // The pull started on generation 0; a new sign-in moved it to 1 before the messages came back.
    // Another household, so the one-second gap after the previous test's pull doesn't skip this one.
    db.current = row({ householdId: "h2", generation: 1 });
    db.updates.length = 0;
    let pulls = 0;
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith(":pull")) pulls++;
      return realFetch(url, init);
    });
    await pullNestEvents(row({ householdId: "h2" }));
    expect(pulls).toBe(1);
    expect(acked).toEqual([]);
    expect(db.updates).toEqual([]);
  });

  it("waits for a sign-in in progress before sorting or acknowledging pulled events", async () => {
    const data = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
    const acked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith(":pull")) {
        // A ring from the doorbell the new sign-in is about to save: the old row doesn't know this device.
        const ring = msg({ "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "s7" } }, undefined, "enterprises/p1/devices/new-bell");
        return new Response(JSON.stringify({ receivedMessages: [{ ackId: "c1", message: { data: data(ring) } }] }), { status: 200 });
      }
      if (url.endsWith(":acknowledge")) acked.push(...(JSON.parse(String(init.body)) as { ackIds: string[] }).ackIds);
      return new Response("{}", { status: 200 });
    });
    db.current = row({ householdId: "h3" });
    db.updates.length = 0;
    let finishSignIn!: () => void;
    const signIn = withNestCleanup("h3", async () => {
      await new Promise<void>((r) => (finishSignIn = r));
      db.current = row({ householdId: "h3", deviceName: "enterprises/p1/devices/new-bell", generation: 1 });
    });
    const pull = pullNestEvents(row({ householdId: "h3" }));
    await new Promise((r) => setTimeout(r, 10));
    expect(acked).toEqual([]); // Still waiting for the sign-in.
    finishSignIn();
    await signIn;
    await pull;
    expect(acked).toEqual([]);
    expect(db.updates).toEqual([]);
  });

  it("keeps one alert per visit: a person seen after the ring doesn't flash again", () => {
    const at = new Date();
    const ring = { id: "s1", type: "ring" as const, at };
    expect(newerDoorEvent(ring, { id: "s1", type: "person", at: new Date(at.getTime() + 2000) })).toBe(ring);
    // The ring keeps its own time, so a TV seeing it for the first time still finds it fresh.
    expect(newerDoorEvent({ id: "s1", type: "motion", at }, { id: "s1", type: "ring", at: new Date(at.getTime() + 2000) })).toMatchObject({
      id: "s1",
      type: "ring",
      at: new Date(at.getTime() + 2000),
    });
    expect(newerDoorEvent(ring, { id: "s2", type: "motion", at: new Date(at.getTime() + 60_000) })).toMatchObject({ id: "s2" });
  });

  it("alerts again for a second press during the same visit", () => {
    const at = new Date("2026-12-14T20:00:00Z");
    const first = parseNestEvent(msg({ "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "s1", eventId: "e1" } }, at.toISOString()), DEVICE);
    const again = parseNestEvent(
      msg({ "sdm.devices.events.DoorbellChime.Chime": { eventSessionId: "s1", eventId: "e2" } }, new Date(at.getTime() + 40_000).toISOString()),
      DEVICE,
    );
    expect(first?.id).toBe("s1#e1");
    expect(newerDoorEvent(first, again)).toMatchObject({ id: "s1#e2" });
    // The same press reported twice stays one ring; a later person update in the visit doesn't replace it.
    expect(newerDoorEvent(again, { ...again!, at: new Date(at.getTime() + 41_000) })).toBe(again);
    expect(newerDoorEvent(again, { id: "s1", type: "person", at: new Date(at.getTime() + 50_000) })).toBe(again);
  });
});

describe("withNestCleanup", () => {
  function gate() {
    let open!: () => void;
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  }

  it("runs a sign-in and a disconnect for one household strictly one after the other", async () => {
    const log: string[] = [];
    const exchange = gate();
    const signIn = withNestCleanup("h1", async () => {
      log.push("sign-in read");
      await exchange.p; // Google is being asked
      log.push("sign-in save");
    });
    const disconnect = withNestCleanup("h1", async () => {
      log.push("disconnect reset");
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(["sign-in read"]); // the reset can't land between read and save
    exchange.open();
    await Promise.all([signIn, disconnect]);
    expect(log).toEqual(["sign-in read", "sign-in save", "disconnect reset"]);
  });

  it("makes a sign-in wait for a revoke already running, and keeps going after a failure", async () => {
    const log: string[] = [];
    const revoke = gate();
    const cleanup = withNestCleanup("h1", async () => {
      await revoke.p;
      log.push("revoked");
      throw new Error("Google down");
    });
    const signIn = withNestCleanup("h1", async () => {
      log.push("sign-in");
      return 7;
    });
    const other = await withNestCleanup("h2", async () => "other household runs at once");
    expect(other).toBe("other household runs at once");
    expect(log).toEqual([]);
    revoke.open();
    await expect(cleanup).rejects.toThrow("Google down");
    await expect(signIn).resolves.toBe(7);
    expect(log).toEqual(["revoked", "sign-in"]);
  });
});

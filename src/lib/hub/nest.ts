import { prisma } from "@/lib/db";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";

/**
 * Google Nest doorbell through Google's Device Access (Smart Device Management) API.
 *
 * The family makes their own Device Access project (a one-time $5 Google fee) and Google Cloud
 * project. SlipNote signs in to it once, finds the doorbell, and makes a Pub/Sub topic and pull
 * subscription in their Cloud project for ring, person and motion events. The server pulls events
 * when a screen asks (no public address needed), and hands the screens WebRTC answers for the live
 * view; the video itself goes straight from Google to the screen.
 */

const SDM = "https://smartdevicemanagement.googleapis.com/v1";
const PUBSUB = "https://pubsub.googleapis.com/v1";
/** Google's own setup guide sends people back here; they copy the address into SlipNote. */
export const NEST_REDIRECT = "https://www.google.com";
export const NEST_SCOPES = ["https://www.googleapis.com/auth/sdm.service", "https://www.googleapis.com/auth/pubsub"];
const TOPIC_ID = "slipnote-doorbell";
const SUBSCRIPTION_ID = "slipnote-doorbell";
/** Who publishes Nest events into a topic you own (from Google's Device Access guide). */
const SDM_PUBLISHER = "group:sdm-publisher@googlegroups.com";

export type DoorEventType = "ring" | "person" | "motion";

export class NestError extends Error {}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiryDate: number;
}

export async function getNest(householdId: string) {
  return prisma.hubNest.upsert({ where: { householdId }, create: { householdId }, update: {} });
}
export type NestRow = Awaited<ReturnType<typeof getNest>>;

/** The OAuth client the family made for SlipNote (saved on the doorbell setup page). */
export function nestClient(row: NestRow): { id: string; secret: string } | null {
  if (!row.clientId || !row.clientSecretCiphertext) return null;
  try {
    return { id: row.clientId, secret: decryptAtRest(row.clientSecretCiphertext) };
  } catch {
    return null;
  }
}

/** Device Access project IDs are UUIDs; Cloud project IDs are short lowercase names. */
export const DEVICE_ACCESS_PROJECT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLOUD_PROJECT = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

export function nestAuthUrl(row: NestRow): string {
  const client = nestClient(row);
  if (!client) throw new NestError("Add the Google client ID and secret first.");
  if (!DEVICE_ACCESS_PROJECT.test(row.projectId)) throw new NestError("Add the Device Access project ID first.");
  const params = new URLSearchParams({
    redirect_uri: NEST_REDIRECT,
    access_type: "offline",
    prompt: "consent",
    client_id: client.id,
    response_type: "code",
    scope: NEST_SCOPES.join(" "),
  });
  return `https://nestservices.google.com/partnerconnections/${row.projectId}/auth?${params}`;
}

/** The sign-in code from what the person pasted: the whole google.com address, or just the code. */
export function codeFromPasted(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const m = text.match(/(?:^|[?&#])code=([^&#\s]+)/);
  if (m) {
    let code: string;
    try {
      code = decodeURIComponent(m[1]);
    } catch {
      return null;
    }
    return /^[\w./-]{10,512}$/.test(code) ? code : null;
  }
  return /^[\w./-]{10,512}$/.test(text) ? text : null;
}

async function tokenRequest(body: Record<string, string>): Promise<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }> {
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // Google couldn't be reached: handled like any other refusal (shown, and retried later).
    return { error: "network" };
  }
  const data = (await res.json().catch(() => ({}))) as Awaited<ReturnType<typeof tokenRequest>>;
  if (!res.ok && !data.error) data.error = `HTTP ${res.status}`;
  return data;
}

export async function exchangeNestCode(row: NestRow, code: string): Promise<Tokens> {
  const client = nestClient(row);
  if (!client) throw new NestError("Add the Google client ID and secret first.");
  const data = await tokenRequest({
    code,
    client_id: client.id,
    client_secret: client.secret,
    redirect_uri: NEST_REDIRECT,
    grant_type: "authorization_code",
  });
  if (!data.access_token || !data.refresh_token) {
    throw new NestError(
      data.error === "invalid_grant"
        ? "That sign-in code was already used or ran out. Click the sign-in button again."
        : `Google didn't accept the sign-in (${data.error_description ?? data.error ?? "unknown"}).`,
    );
  }
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiryDate: Date.now() + (data.expires_in ?? 3600) * 1000 };
}

export function saveTokens(tokens: Tokens): string {
  return encryptAtRest(JSON.stringify(tokens));
}

/**
 * Ending a connection (disconnect, or a new project) and finishing a sign-in run through here, one at
 * a time per household. Google ends the whole grant on a revoke, so a sign-in that got its tokens while
 * an old token was being revoked could lose them, and a reset between a sign-in's read and save would
 * let it save over the reset. A doorbell pull sorts and acknowledges its messages through here too, so
 * it never acknowledges an event in the middle of a sign-in that is moving to another doorbell. SlipNote runs as one server process, so this in-memory queue covers every request.
 */
const cleanups = new Map<string, Promise<void>>();

export async function withNestCleanup<T>(householdId: string, work: () => Promise<T>): Promise<T> {
  const prev = cleanups.get(householdId);
  const run = (async () => {
    await prev;
    return work();
  })();
  const marker = run.then(
    () => undefined,
    () => undefined,
  );
  cleanups.set(householdId, marker);
  try {
    return await run;
  } finally {
    if (cleanups.get(householdId) === marker) cleanups.delete(householdId);
  }
}

/**
 * Best effort when disconnecting: delete the events subscription and tell Google to end the sign-in,
 * so nothing keeps queueing or stays allowed. Failures are ignored (the app forgets it either way).
 *
 * When a new sign-in replaces this one, pass `replacedBy`: the old subscription is removed only if
 * the new connection doesn't use it, and the Google grant is left alone (with the same Google
 * account and project, ending the old grant would end the new sign-in too).
 */
export async function forgetNestConnection(row: NestRow, replacedBy?: { subscription: string }): Promise<void> {
  if (!row.tokenCiphertext) return;
  let refreshToken = "";
  try {
    refreshToken = (JSON.parse(decryptAtRest(row.tokenCiphertext)) as Tokens).refreshToken;
  } catch {
    return;
  }
  if (row.subscription && row.subscription !== replacedBy?.subscription) {
    try {
      const token = await nestAccessToken(row);
      await google(`${PUBSUB}/${row.subscription}`, token, { method: "DELETE" });
    } catch {
      // Google removes unused subscriptions by itself after a while.
    }
  }
  refreshPause.delete(row.householdId);
  if (replacedBy) return;
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);
}

const refreshing = new Map<string, Promise<string>>();
const refreshPause = new Map<string, { until: number; wait: number; token: string; message: string }>();
const PULL_ERROR = "Couldn't read doorbell events from Google";
/** Problems that go away by themselves once Google answers again (others stay until fixed). */
const TRANSIENT = [PULL_ERROR, "Google sign-in refresh failed"];

/** A working access token for this household's Nest connection, refreshed when needed. */
export async function nestAccessToken(row: NestRow): Promise<string> {
  if (!row.tokenCiphertext) throw new NestError("The doorbell isn't connected to Google yet.");
  let tokens: Tokens;
  try {
    tokens = JSON.parse(decryptAtRest(row.tokenCiphertext)) as Tokens;
  } catch {
    throw new NestError("The Google sign-in couldn't be read. Connect the doorbell again.");
  }
  if (tokens.expiryDate > Date.now() + 60_000) return tokens.accessToken;
  const running = refreshing.get(row.householdId);
  if (running) return running;
  // After a failed refresh, wait before asking Google again (screens ask every few seconds).
  const pause = refreshPause.get(row.householdId);
  if (pause && pause.until > Date.now() && pause.token === row.tokenCiphertext) throw new NestError(pause.message);
  const job = (async () => {
    const client = nestClient(row);
    if (!client) throw new NestError("The Google client ID or secret is missing.");
    const data = await tokenRequest({
      client_id: client.id,
      client_secret: client.secret,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    });
    if (!data.access_token) {
      const message =
        data.error === "invalid_grant"
          ? "Google ended the doorbell sign-in. Connect it again on the TV hub settings page."
          : `Google sign-in refresh failed (${data.error ?? "unknown"}).`;
      // Only if still signed in with these tokens (a disconnect may have happened meanwhile).
      await prisma.hubNest
        .updateMany({ where: { householdId: row.householdId, tokenCiphertext: row.tokenCiphertext }, data: { lastError: message } })
        .catch(() => undefined);
      const prev = refreshPause.get(row.householdId);
      // A refresh token Google ended won't come back: wait an hour. Other trouble: 1 minute, doubling to 15.
      const wait = data.error === "invalid_grant" ? 60 * 60_000 : Math.min((prev?.wait ?? 30_000) * 2, 15 * 60_000);
      refreshPause.set(row.householdId, { until: Date.now() + wait, wait, token: row.tokenCiphertext, message });
      throw new NestError(message);
    }
    refreshPause.delete(row.householdId);
    const next = { ...tokens, accessToken: data.access_token, expiryDate: Date.now() + (data.expires_in ?? 3600) * 1000 };
    await prisma.hubNest.updateMany({
      where: { householdId: row.householdId, tokenCiphertext: row.tokenCiphertext },
      data: { tokenCiphertext: saveTokens(next), ...(TRANSIENT.some((t) => row.lastError.startsWith(t)) ? { lastError: "" } : {}) },
    });
    return next.accessToken;
  })().finally(() => refreshing.delete(row.householdId));
  refreshing.set(row.householdId, job);
  return job;
}

async function google<T>(
  url: string,
  token: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

function googleMessage(data: unknown, fallback: string): string {
  const msg = (data as { error?: { message?: string } })?.error?.message;
  return msg ? `${fallback}: ${msg}` : fallback;
}

interface SdmDevice {
  name: string;
  type: string;
  traits?: Record<string, { supportedProtocols?: string[] } | undefined>;
  parentRelations?: Array<{ displayName?: string }>;
}

/** The doorbell among the devices Google shares with SlipNote (a doorbell first, else any camera with live video). */
export function pickDoorbell(devices: SdmDevice[]): { name: string; label: string; webrtc: boolean } | null {
  const live = (d: SdmDevice) => d.traits?.["sdm.devices.traits.CameraLiveStream"];
  const d =
    devices.find((x) => x.type === "sdm.devices.types.DOORBELL") ??
    devices.find((x) => live(x));
  if (!d) return null;
  return {
    name: d.name,
    label: d.parentRelations?.[0]?.displayName || "Front door",
    webrtc: (live(d)?.supportedProtocols ?? []).includes("WEB_RTC"),
  };
}

export async function listNestDevices(projectId: string, token: string): Promise<SdmDevice[]> {
  const r = await google<{ devices?: SdmDevice[] }>(`${SDM}/enterprises/${projectId}/devices`, token);
  if (r.status !== 200) throw new NestError(googleMessage(r.data, "Google wouldn't list the Nest devices"));
  return r.data.devices ?? [];
}

/**
 * Make (or reuse) the Pub/Sub topic Nest publishes doorbell events to, let Nest publish to it, and
 * make the pull subscription SlipNote reads. Returns the topic name to paste into the Device
 * Access Console.
 */
export async function setUpNestEvents(cloudProjectId: string, token: string): Promise<{ topic: string; subscription: string }> {
  const topic = `projects/${cloudProjectId}/topics/${TOPIC_ID}`;
  const subscription = `projects/${cloudProjectId}/subscriptions/${SUBSCRIPTION_ID}`;
  const t = await google(`${PUBSUB}/${topic}`, token, { method: "PUT", body: { messageRetentionDuration: "600s" } });
  if (t.status !== 200 && t.status !== 409) throw new NestError(googleMessage(t.data, "Couldn't make the events topic (is the Pub/Sub API turned on in that Google Cloud project?)"));
  // Policy version 3 keeps any conditional bindings someone added to an existing topic intact.
  const p = await google<{ bindings?: Array<{ role: string; members: string[]; condition?: unknown }>; etag?: string }>(
    `${PUBSUB}/${topic}:getIamPolicy?options.requestedPolicyVersion=3`,
    token,
  );
  if (p.status !== 200) throw new NestError(googleMessage(p.data, "Couldn't read who may publish to the events topic"));
  const bindings = p.data.bindings ?? [];
  const pub = bindings.find((b) => b.role === "roles/pubsub.publisher" && !b.condition);
  if (!pub?.members.includes(SDM_PUBLISHER)) {
    if (pub) pub.members.push(SDM_PUBLISHER);
    else bindings.push({ role: "roles/pubsub.publisher", members: [SDM_PUBLISHER] });
    const s = await google(`${PUBSUB}/${topic}:setIamPolicy`, token, {
      method: "POST",
      body: { policy: { version: 3, bindings, etag: p.data.etag }, updateMask: "bindings,etag,version" },
    });
    if (s.status !== 200) throw new NestError(googleMessage(s.data, "Couldn't let Nest publish to the events topic"));
  }
  const sub = await google(`${PUBSUB}/${subscription}`, token, {
    method: "PUT",
    // Events older than a few minutes are no use on a TV; no expiry so a long holiday doesn't break it.
    body: { topic, ackDeadlineSeconds: 10, messageRetentionDuration: "600s", expirationPolicy: {} },
  });
  if (sub.status === 409) {
    // The name is taken: reuse it only if it reads the same topic.
    const existing = await google<{ topic?: string }>(`${PUBSUB}/${subscription}`, token);
    if (existing.status !== 200) throw new NestError(googleMessage(existing.data, "Couldn't check the existing events subscription"));
    if (existing.data.topic !== topic) {
      throw new NestError(
        `A subscription called ${SUBSCRIPTION_ID} already exists in that Google Cloud project but reads a different topic. Delete it in Google Cloud (Pub/Sub, Subscriptions), then sign in again.`,
      );
    }
  } else if (sub.status !== 200) throw new NestError(googleMessage(sub.data, "Couldn't make the events subscription"));
  return { topic, subscription };
}

const EVENT_KINDS: Record<string, DoorEventType> = {
  "sdm.devices.events.DoorbellChime.Chime": "ring",
  "sdm.devices.events.CameraPerson.Person": "person",
  "sdm.devices.events.CameraMotion.Motion": "motion",
};
const RANK: Record<string, number> = { ring: 3, person: 2, motion: 1 };

export interface DoorEvent {
  id: string;
  type: DoorEventType;
  at: Date;
}

/** A Pub/Sub message from Nest as a doorbell event for this device, or null. */
export function parseNestEvent(json: unknown, deviceName: string): DoorEvent | null {
  const msg = json as {
    eventId?: string;
    timestamp?: string;
    eventThreadState?: string;
    resourceUpdate?: { name?: string; events?: Record<string, { eventSessionId?: string; eventId?: string }> };
  };
  const update = msg?.resourceUpdate;
  if (!update?.events || (deviceName && update.name !== deviceName)) return null;
  let best: DoorEvent | null = null;
  for (const [key, ev] of Object.entries(update.events)) {
    const type = EVENT_KINDS[key];
    if (!type) continue;
    const at = new Date(msg.timestamp ?? Date.now());
    if (Number.isNaN(at.getTime())) continue;
    // One visit (session) is one alert, however many updates Google sends about it. Each press of
    // the button is its own ring, though, so a second press during the same visit alerts again.
    const session = ev?.eventSessionId ?? ev?.eventId ?? msg.eventId ?? at.toISOString();
    const id = type === "ring" && ev?.eventSessionId && ev.eventId ? `${session}#${ev.eventId}` : session;
    if (!best || RANK[type] > RANK[best.type]) best = { id, type, at };
  }
  return best;
}

const lastPull = new Map<string, number>();
const pulling = new Map<string, Promise<void>>();
const PULL_GAP_MS = 1_000;
/** Google holds a pull open until an event comes or this runs out, so events arrive within a second or two. */
const LONG_POLL_MS = 25_000;

/** Merge two reports: the newest visit wins; for the same visit, the stronger kind (a ring beats motion), or the newer press of the button. */
export function newerDoorEvent(a: DoorEvent | null, b: DoorEvent | null): DoorEvent | null {
  if (!a) return b;
  if (!b) return a;
  const visit = (e: DoorEvent) => e.id.split("#")[0];
  if (visit(a) === visit(b)) {
    // Another press of the button in the same visit: the newer press wins.
    if (a.type === "ring" && b.type === "ring" && a.id !== b.id) return b.at > a.at ? b : a;
    // The stronger kind keeps its own time: a ring 2 s ago is fresh even if motion started the visit 25 s ago.
    return RANK[b.type] > RANK[a.type] ? b : a;
  }
  return b.at > a.at ? b : a;
}

/**
 * Wait for doorbell events from Pub/Sub (one long pull at a time per household, started by screens
 * asking) and keep the newest. Messages are acknowledged only after the event is saved, so a failed
 * save means Google sends them again.
 */
export function pullNestEvents(row: NestRow): Promise<void> {
  if (!row.subscription || !row.tokenCiphertext) return Promise.resolve();
  const key = row.householdId;
  const running = pulling.get(key);
  if (running) return running;
  if (Date.now() - (lastPull.get(key) ?? 0) < PULL_GAP_MS) return Promise.resolve();
  const job = (async () => {
    const token = await nestAccessToken(row);
    let r: { status: number; data: { receivedMessages?: Array<{ ackId: string; message?: { data?: string } }> } };
    try {
      r = await google(`${PUBSUB}/${row.subscription}:pull`, token, { method: "POST", body: { maxMessages: 20 }, timeoutMs: LONG_POLL_MS });
    } catch {
      return; // Nothing came before the wait ran out.
    }
    if (r.status !== 200) {
      const message = googleMessage(r.data, PULL_ERROR);
      if (row.lastError !== message) {
        await prisma.hubNest.updateMany({ where: { householdId: key, generation: row.generation }, data: { lastError: message } });
      }
      return;
    }
    const received = r.data.receivedMessages ?? [];
    // Sort, save and acknowledge in the same per-household queue as sign-in and disconnect. A sign-in can
    // move the subscription's events to another doorbell before it saves; running here, this either
    // finishes first or sees the new generation afterwards and leaves the messages for the next pull.
    await withNestCleanup(key, async () => {
      let newest: DoorEvent | null = null;
      for (const m of received) {
        try {
          const json = JSON.parse(Buffer.from(m.message?.data ?? "", "base64").toString("utf8"));
          newest = newerDoorEvent(newest, parseNestEvent(json, row.deviceName));
        } catch {
          // Not an event we understand.
        }
      }
      // Compare with what's saved now (another pull may have saved something meanwhile).
      const current = await prisma.hubNest.findUnique({ where: { householdId: key } });
      const data: { lastError?: string; lastEventId?: string; lastEventType?: string; lastEventAt?: Date } = {};
      if (current && TRANSIENT.some((t) => current.lastError.startsWith(t))) data.lastError = "";
      if (newest && current) {
        const saved: DoorEvent | null =
          current.lastEventId && current.lastEventAt
            ? { id: current.lastEventId, type: current.lastEventType as DoorEventType, at: current.lastEventAt }
            : null;
        const pick = newerDoorEvent(saved, newest);
        if (pick && (pick.id !== saved?.id || pick.type !== saved?.type)) {
          Object.assign(data, { lastEventId: pick.id, lastEventType: pick.type, lastEventAt: pick.at });
        }
      }
      // If the doorbell was disconnected or signed in again while this pull ran (every connection change
      // moves the generation), save nothing and leave the messages unacknowledged: both connections read
      // the same subscription, so Google hands them to the new connection's next pull instead of losing them.
      if (!current || current.generation !== row.generation) return;
      if (Object.keys(data).length) {
        const saved = await prisma.hubNest.updateMany({ where: { householdId: key, generation: row.generation }, data });
        if (saved.count === 0) return; // Changed between the read and the write: same as above.
      }
      if (received.length) {
        await google(`${PUBSUB}/${row.subscription}:acknowledge`, token, { method: "POST", body: { ackIds: received.map((m) => m.ackId) } });
      }
    });
  })()
    .catch(() => undefined)
    .finally(() => {
      lastPull.set(key, Date.now());
      pulling.delete(key);
    });
  pulling.set(key, job);
  return job;
}

async function execute<T>(row: NestRow, command: string, params: Record<string, string>): Promise<T> {
  if (!row.deviceName) throw new NestError("No doorbell is connected.");
  const token = await nestAccessToken(row);
  const r = await google<{ results?: T }>(`${SDM}/${row.deviceName}:executeCommand`, token, {
    method: "POST",
    body: { command: `sdm.devices.commands.CameraLiveStream.${command}`, params },
  });
  if (r.status !== 200) throw new NestError(googleMessage(r.data, "The doorbell didn't answer"));
  return (r.data.results ?? {}) as T;
}

export interface LiveStream {
  answerSdp: string;
  mediaSessionId: string;
  expiresAt: string;
}

export function startDoorStream(row: NestRow, offerSdp: string): Promise<LiveStream> {
  return execute<LiveStream>(row, "GenerateWebRtcStream", { offerSdp });
}

export function extendDoorStream(row: NestRow, mediaSessionId: string): Promise<{ mediaSessionId: string; expiresAt: string }> {
  return execute(row, "ExtendWebRtcStream", { mediaSessionId });
}

export async function stopDoorStream(row: NestRow, mediaSessionId: string): Promise<void> {
  await execute(row, "StopWebRtcStream", { mediaSessionId });
}

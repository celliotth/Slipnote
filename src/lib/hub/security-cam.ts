import { createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { guardedFetch, isBlockedAddressError } from "@/lib/net/guarded-fetch";
import { isLoopbackOrLinkLocal } from "@/lib/net/ip";
import { readCapped } from "@/lib/net/read-capped";

/**
 * A security camera on the home network, shown on the TV as a still picture that refreshes every
 * couple of seconds. The SlipNote server fetches the picture (with the camera's login, which never
 * reaches a screen) and hands the screen just the JPEG.
 *
 * Any camera with a snapshot address works. Many cameras (Hikvision and the brands built on it,
 * Dahua/Amcrest, Reolink, Axis…) have one; it usually needs a username and password, with Basic or
 * Digest sign-in. Both are handled here.
 */

/** Where the picture comes from, with any login pulled out of the address. */
export interface SnapshotSource {
  url: string;
  user: string;
  password: string;
}

/**
 * Reads what someone pastes: a snapshot address (http/https), the rtsp:// link they use in VLC, or just
 * the camera's address. An rtsp:// link or a bare address becomes the Hikvision-style snapshot address
 * (/ISAPI/Streaming/channels/<channel>/picture), the commonest kind; other brands paste their own
 * snapshot address. A login written into the address (user:pass@) is returned separately.
 */
export function parseSnapshotInput(input: string): SnapshotSource | null {
  let raw = input.trim();
  if (!raw || raw.length > 500 || /\s/.test(raw)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `http://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!u.hostname) return null;
  const decode = (v: string) => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v; // a stray "%" in a password: keep it as typed
    }
  };
  const user = decode(u.username);
  const password = decode(u.password);
  u.username = "";
  u.password = "";
  const scheme = u.protocol.toLowerCase();
  if (scheme === "rtsp:" || scheme === "rtsps:") {
    // rtsp://cam:554/Streaming/Channels/101 -> http://cam/ISAPI/Streaming/channels/101/picture
    const channel = /\/channels\/(\d{1,4})/i.exec(u.pathname)?.[1] ?? "101";
    return { url: `http://${u.hostname}/ISAPI/Streaming/channels/${channel}/picture`, user, password };
  }
  if (scheme !== "http:" && scheme !== "https:") return null;
  if (u.pathname === "/" && !u.search) u.pathname = "/ISAPI/Streaming/channels/101/picture";
  u.hash = "";
  return { url: u.toString(), user, password };
}

/** The address as the settings page shows it: never with a login in it. */
export function displaySnapshotUrl(url: string): string {
  try {
    const u = new URL(url);
    u.username = "";
    u.password = "";
    return u.toString();
  } catch {
    return "";
  }
}

/** The parts of a `WWW-Authenticate: Digest …` header. */
export function parseDigestChallenge(header: string): Record<string, string> | null {
  const m = /^\s*Digest\s+(.*)$/i.exec(header);
  if (!m) return null;
  const out: Record<string, string> = {};
  const re = /([a-z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^,\s]*))/gi;
  let p: RegExpExecArray | null;
  while ((p = re.exec(m[1]!))) out[p[1]!.toLowerCase()] = p[2] !== undefined ? p[2].replace(/\\(.)/g, "$1") : p[3]!;
  return out.nonce && out.realm !== undefined ? out : null;
}

/** The `Authorization: Digest …` answer to a challenge (RFC 7616: MD5 or SHA-256, qop auth or none). */
export function digestAuthorization(
  challenge: Record<string, string>,
  opts: { user: string; password: string; method: string; uri: string; cnonce?: string; nc?: number },
): string | null {
  const algo = (challenge.algorithm ?? "MD5").toUpperCase();
  const sess = algo.endsWith("-SESS");
  const base = sess ? algo.slice(0, -5) : algo;
  const hashName = base === "MD5" ? "md5" : base === "SHA-256" ? "sha256" : null;
  if (!hashName) return null;
  const h = (s: string) => createHash(hashName).update(s, "utf8").digest("hex");
  const qops = (challenge.qop ?? "").split(",").map((q) => q.trim().toLowerCase()).filter(Boolean);
  if (qops.length && !qops.includes("auth")) return null;
  const qop = qops.length ? "auth" : "";
  const cnonce = opts.cnonce ?? randomBytes(8).toString("hex");
  const nc = (opts.nc ?? 1).toString(16).padStart(8, "0");
  let ha1 = h(`${opts.user}:${challenge.realm}:${opts.password}`);
  if (sess) ha1 = h(`${ha1}:${challenge.nonce}:${cnonce}`);
  const ha2 = h(`${opts.method}:${opts.uri}`);
  const response = qop ? h(`${ha1}:${challenge.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : h(`${ha1}:${challenge.nonce}:${ha2}`);
  const q = (s: string) => `"${s.replace(/(["\\])/g, "\\$1")}"`;
  const parts = [
    `username=${q(opts.user)}`,
    `realm=${q(challenge.realm!)}`,
    `nonce=${q(challenge.nonce!)}`,
    `uri=${q(opts.uri)}`,
    `response=${q(response)}`,
  ];
  if (challenge.algorithm) parts.push(`algorithm=${challenge.algorithm}`);
  if (challenge.opaque !== undefined) parts.push(`opaque=${q(challenge.opaque)}`);
  if (qop) parts.push(`qop=${qop}`, `nc=${nc}`);
  // The -sess algorithms hash the cnonce in, so the camera needs it even without qop.
  if (qop || sess) parts.push(`cnonce=${q(cnonce)}`);
  return `Digest ${parts.join(", ")}`;
}

export type Snapshot =
  | { ok: true; type: string; body: Buffer }
  /** `login`: the camera turned the sign-in down, so asking again soon could lock the camera's account. */
  | { ok: false; error: string; login?: boolean };

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
interface FetchOptions {
  fetcher?: Fetcher;
  /** Tests only: let the fake camera live on this machine. */
  allowLoopback?: boolean;
  lookupHost?: (host: string) => Promise<string[]>;
}

/**
 * Cameras live on the home network, so private addresses are fine. This machine itself, link-local
 * addresses (cloud metadata services live there) and "any address" are not: a camera is never there.
 */
export function isBlockedCamAddress(ip: string): boolean {
  return isLoopbackOrLinkLocal(ip);
}

async function defaultLookup(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((r) => r.address);
}

async function checkHost(url: URL, opts: FetchOptions, msLeft: number): Promise<string | null> {
  if (opts.allowLoopback) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$/i.test(host) || /\.localhost$/i.test(host)) return "SlipNote can't use its own address as a camera.";
  let addresses: string[];
  try {
    if (isIP(host)) addresses = [host];
    else {
      // A name lookup that hangs must not hold the screen's request past the picture's deadline.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("lookup timed out")), Math.max(0, msLeft));
      });
      try {
        addresses = await Promise.race([(opts.lookupHost ?? defaultLookup)(host), late]);
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    return "SlipNote couldn't find that camera name on the network. Try the camera's IP address.";
  }
  if (!addresses.length || addresses.some(isBlockedCamAddress)) return "That address can't be a camera. Use the camera's own IP address.";
  return null;
}

/**
 * The schemes in a `WWW-Authenticate` value, split where a new scheme starts ("…, Basic realm=…"),
 * never inside a quoted value (a realm may hold a comma).
 */
function splitChallenges(header: string): string[] {
  const out: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < header.length; i++) {
    const ch = header[i];
    if (quoted) {
      if (ch === "\\") i++;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === "," && /^\s*[A-Za-z][A-Za-z0-9_-]*\s+[A-Za-z0-9_-]+\s*=/.test(header.slice(i + 1))) {
      out.push(header.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(header.slice(start).trim());
  return out.filter(Boolean);
}

/** The Digest challenge out of a `WWW-Authenticate` value that may list several schemes (Digest and Basic, say). */
export function digestChallengeFrom(header: string): Record<string, string> | null {
  const digest = splitChallenges(header).find((c) => /^Digest\s/i.test(c));
  return digest ? parseDigestChallenge(digest) : null;
}

/** True when the bytes really start like a JPEG, PNG, WebP or GIF (a camera error page with an image type is not). */
export function looksLikePicture(body: Buffer): boolean {
  if (body.length < 12) return false;
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return true;
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true;
  if (body.subarray(0, 4).toString("latin1") === "RIFF" && body.subarray(8, 12).toString("latin1") === "WEBP") return true;
  return /^GIF8[79]a/.test(body.subarray(0, 6).toString("latin1"));
}

/** One picture from the camera, signing in with Basic or Digest as the camera asks. */
export async function fetchSnapshot(src: SnapshotSource, opts: FetchOptions = {}): Promise<Snapshot> {
  // The real fetch connects only to addresses that pass the camera rule, whatever the name resolves to later.
  const fetcher: Fetcher = opts.fetcher ?? (opts.allowLoopback ? fetch : (u, init) => guardedFetch(u, init, isBlockedCamAddress));
  const deadline = Date.now() + TIMEOUT_MS;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  // The login only ever goes to the camera's own origin (same scheme, host and port), so a redirect
  // can't send it to another machine or drop it from https to plain http.
  const origin = new URL(src.url).origin;
  // Each hop is checked before SlipNote goes there.
  const get = async (from: URL, authorization?: string) => {
    let url = from;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const blocked = await checkHost(url, opts, deadline - Date.now());
      if (blocked) return { blocked };
      if (ctrl.signal.aborted) throw Object.assign(new Error("timed out"), { name: "AbortError" });
      const sameOrigin = url.origin === origin;
      const res = await fetcher(url.toString(), {
        method: "GET",
        headers: { Accept: "image/jpeg,image/*", ...(authorization && sameOrigin ? { Authorization: authorization } : {}) },
        cache: "no-store",
        redirect: "manual",
        signal: ctrl.signal,
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel().catch(() => undefined);
        const next = new URL(location, url);
        if (next.protocol !== "http:" && next.protocol !== "https:") return { blocked: "The camera sent SlipNote somewhere it can't go." };
        url = next;
        continue;
      }
      const type = res.headers.get("content-type") ?? "";
      // Read the body inside the timeout too: a camera can stall mid-picture.
      const body = res.ok ? await readCapped(res, MAX_BYTES) : null;
      if (!res.ok) await res.body?.cancel().catch(() => undefined);
      return { res, url, type, body, tooBig: res.ok && body === null };
    }
    return { blocked: "The camera's address redirects too many times." };
  };
  try {
    let r = await get(new URL(src.url));
    if (r.res?.status === 401 && (src.user || src.password) && Date.now() < deadline) {
      const challenged = r.url!;
      // Only answer a challenge from the camera's own origin, and sign the address that asked.
      if (challenged.origin !== origin) return { ok: false, error: "The camera's address sends SlipNote to a different address to sign in. Use the camera's own snapshot address." };
      const challenges = r.res.headers.get("www-authenticate") ?? "";
      const digest = digestChallengeFrom(challenges);
      const auth = digest
        ? digestAuthorization(digest, { user: src.user, password: src.password, method: "GET", uri: `${challenged.pathname}${challenged.search}` })
        : /(^|,)\s*basic\b/i.test(challenges) || !challenges
          ? `Basic ${Buffer.from(`${src.user}:${src.password}`, "utf8").toString("base64")}`
          : null;
      if (!auth) return { ok: false, error: "The camera asks for a kind of sign-in SlipNote doesn't know." };
      r = await get(challenged, auth);
    }
    if ("blocked" in r && r.blocked) return { ok: false, error: r.blocked };
    const { res, type, body, tooBig } = r as { res: Response; type: string; body: Buffer | null; tooBig: boolean };
    if (res.status === 403) {
      return {
        ok: false,
        login: true,
        error: "The camera said no. It may have locked the login after too many tries (wait a few minutes), or this user isn't allowed to see pictures.",
      };
    }
    if (res.status === 401) {
      return {
        ok: false,
        login: true,
        error: src.user ? "The camera turned down the username or password." : "The camera needs a username and password.",
      };
    }
    if (res.status === 404) return { ok: false, error: "The camera has no picture at that address. Check the snapshot address." };
    if (tooBig) return { ok: false, error: "That address sends too much (over 8 MB). Use the camera's snapshot (still picture) address, not its video." };
    if (!res.ok || !body) return { ok: false, error: `The camera answered with an error (${res.status}).` };
    // Only plain picture types, and bytes that really are one: anything else (an SVG, an error page)
    // is never served from SlipNote's own address.
    if (!/^image\/(jpeg|jpg|png|webp|gif)\s*(;|$)/i.test(type) || body.length < 100 || !looksLikePicture(body)) {
      return { ok: false, error: "That address didn't give a picture. Use the camera's snapshot (still picture) address." };
    }
    return { ok: true, type: type.split(";")[0]!.trim().toLowerCase().replace("image/jpg", "image/jpeg"), body };
  } catch (e) {
    if (isBlockedAddressError(e)) return { ok: false, error: "That address can't be a camera. Use the camera's own IP address." };
    const name = e instanceof Error ? e.name : "";
    if (name === "AbortError" || name === "TimeoutError" || ctrl.signal.aborted) return { ok: false, error: "The camera didn't answer in time. Is it on, and on the same network as SlipNote?" };
    return { ok: false, error: "SlipNote couldn't reach the camera. Check the address, and that it's on the same network as SlipNote." };
  } finally {
    clearTimeout(timer);
  }
}

/** Screens ask every 2 seconds; several screens share one picture, and the camera is asked at most this often. */
const SHARE_MS = 1_500;
/**
 * A turned-down login is remembered this long for the same address and login, so a wrong password
 * isn't tried every 2 seconds by every screen (cameras lock the account after a handful of tries).
 * Saving a new password or address tries again at once.
 */
export const LOGIN_FAIL_MS = 5 * 60_000;
interface Shared {
  key: string;
  pending: Promise<Snapshot>;
  /** Set when the answer arrived; until then every screen waits on the same request. */
  settledAt: number | null;
  hold: number;
}
const recent = new Map<string, Shared>();

/** The latest picture for a household, shared between screens asking at the same moment. */
export function sharedSnapshot(householdId: string, src: SnapshotSource, now = Date.now(), opts?: FetchOptions): Promise<Snapshot> {
  const key = `${src.url}\n${src.user}\n${createHash("sha256").update(src.password).digest("hex")}`;
  const hit = recent.get(householdId);
  // Same camera and login: share a request still on its way, or a fresh answer (or a login wait).
  if (hit && hit.key === key && (hit.settledAt === null || now - hit.settledAt < hit.hold)) return hit.pending;
  const pending = fetchSnapshot(src, opts);
  const entry: Shared = { key, pending, settledAt: null, hold: SHARE_MS };
  recent.set(householdId, entry);
  void pending.then((r) => {
    if (recent.get(householdId) !== entry) return;
    entry.settledAt = Math.max(now, Date.now());
    if (r.ok) return;
    // A login problem waits; anything else (the camera rebooting, say) is tried again on the next ask.
    if (r.login) entry.hold = LOGIN_FAIL_MS;
    else recent.delete(householdId);
  });
  return pending;
}

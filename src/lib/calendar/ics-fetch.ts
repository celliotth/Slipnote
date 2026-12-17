import { isIP } from "node:net";
import { lookup } from "node:dns/promises";
import { guardedFetch, isBlockedAddressError } from "@/lib/net/guarded-fetch";
import { isNonPublicIp, normalizeIp } from "@/lib/net/ip";
import { readCapped } from "@/lib/net/read-capped";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google",
]);

/** Calendar and PDF links must be on the public internet (never the home network, this machine or cloud metadata). */
function isPrivateIp(ip: string): boolean {
  return isNonPublicIp(normalizeIp(ip));
}

/** iCloud and Outlook hand out webcal:// links; they are the same feed over https. */
export function normalizeIcsUrl(raw: string): string {
  const trimmed = raw.trim();
  return /^webcals?:\/\//i.test(trimmed) ? trimmed.replace(/^webcals?:\/\//i, "https://") : trimmed;
}

/** Plain-words reason for a calendar server's error status, tuned to where the link came from. */
export function icsStatusMessage(status: number, rawUrl = ""): string {
  let host = "";
  let path = "";
  try {
    const u = new URL(normalizeIcsUrl(rawUrl));
    host = u.hostname.toLowerCase();
    path = u.pathname;
  } catch {
    /* keep generic */
  }
  const google = host === "calendar.google.com";
  if (status === 404 || status === 410 || status === 401 || status === 403) {
    if (google && /\/public\//.test(path)) {
      return `Google said ${status}: that is the calendar's Public address, and the calendar is not public. In Google Calendar open Settings, pick the calendar, Integrate calendar, and copy "Secret address in iCal format" instead (it has /private- in it).`;
    }
    if (google && !/\.ics$/i.test(path)) {
      return `Google said ${status}: that is a share or web link, not a calendar feed. In Google Calendar open Settings, pick the calendar, Integrate calendar, and copy "Secret address in iCal format".`;
    }
    if (google) {
      return `Google said ${status}: that secret address no longer works (it may have been reset). Copy "Secret address in iCal format" again from Google Calendar Settings, Integrate calendar.`;
    }
    return status === 401 || status === 403
      ? `The calendar server said ${status} (not allowed). Use the calendar's published or secret iCal link, not the page you see when signed in.`
      : `The calendar server said ${status} (not found). The link may be mistyped or no longer published; copy it again.`;
  }
  return `The calendar server said ${status}. It may be having a problem; try again in a minute.`;
}

/** ICS subscriptions must be public HTTPS endpoints (no LAN/metadata SSRF). */
export async function assertSafeIcsUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(normalizeIcsUrl(raw));
  } catch {
    throw new Error("Invalid calendar URL");
  }
  if (url.protocol !== "https:") {
    throw new Error("ICS URL must use https");
  }
  if (BLOCKED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error("ICS URL host is not allowed");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateIp(host)) {
    throw new Error("ICS URL must not point to a private IP");
  }
  try {
    const resolved = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    for (const r of resolved) {
      if (isPrivateIp(r.address)) {
        throw new Error("ICS URL resolves to a private address");
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("private")) throw err;
    throw new Error("Could not resolve ICS URL host");
  }
  return url;
}

const MAX_REDIRECTS = 5;

/**
 * GET a public https link, checking every redirect like the first link and connecting only to
 * public addresses, so a link can't bounce the server onto the home network.
 */
export async function fetchPublicLink(raw: string, accept: string, signal: AbortSignal): Promise<{ res: Response; url: URL }> {
  let next = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safe = await assertSafeIcsUrl(next);
    let res: Response;
    try {
      res = await guardedFetch(safe.toString(), { signal, redirect: "manual", headers: { Accept: accept } }, isPrivateIp);
    } catch (e) {
      if (isBlockedAddressError(e)) throw new Error("That link points to a private address");
      throw e;
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => undefined);
      next = new URL(location, safe).toString();
      continue;
    }
    return { res, url: safe };
  }
  throw new Error("That link redirects too many times.");
}

/** Errors worth saving the calendar anyway and trying again later (the server was down or slow). */
export class TransientFeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientFeedError";
  }
}

export const MAX_FEED_BYTES = 2_000_000;

export async function fetchIcsBody(url: string, timeoutMs = 20_000): Promise<string> {
  const signal = AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    ({ res } = await fetchPublicLink(url, "text/calendar,text/plain,*/*", signal));
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "AbortError" || name === "TimeoutError") throw new TransientFeedError("The calendar server took too long to answer. Try again.");
    throw e;
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    const message = icsStatusMessage(res.status, url);
    throw res.status >= 500 || res.status === 429 ? new TransientFeedError(message) : new Error(message);
  }
  const data = await readCapped(res, MAX_FEED_BYTES);
  if (!data) throw new Error("Calendar feed too large");
  const text = data.toString("utf8");
  if (text.startsWith("%PDF-")) {
    throw new Error("That link is a PDF file, not a calendar feed. For a school's PDF calendar, use \"Add a school calendar from a PDF\" and paste the link there.");
  }
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error("That link did not return a calendar (it looks like a web page). Use the calendar's secret iCal address.");
  }
  return text;
}

/**
 * Download a PDF from a public https link (a school calendar). Every redirect is checked like the
 * first link, so a link can't bounce the server to a private address.
 */
export async function fetchPublicPdf(raw: string, maxBytes: number, timeoutMs = 20_000): Promise<Uint8Array> {
  const { res } = await fetchPublicLink(raw, "application/pdf,*/*", AbortSignal.timeout(timeoutMs));
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error(`The link answered ${res.status}. Open it in a browser to check it still works.`);
  }
  const data = await readCapped(res, maxBytes);
  if (!data) throw new Error(`That file is too big (${Math.round(maxBytes / 1_000_000)} MB at most).`);
  return new Uint8Array(data);
}

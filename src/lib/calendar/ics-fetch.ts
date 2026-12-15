import { isIP } from "node:net";
import { lookup } from "node:dns/promises";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google",
]);

function isPrivateIp(ip: string): boolean {
  if (ip === "::1" || ip === "127.0.0.1") return true;
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("169.254.")) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  return false;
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
  if (isIP(url.hostname) && isPrivateIp(url.hostname)) {
    throw new Error("ICS URL must not point to a private IP");
  }
  try {
    const resolved = await lookup(url.hostname, { all: true });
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

export async function fetchIcsBody(url: string, timeoutMs = 20_000): Promise<string> {
  const safe = await assertSafeIcsUrl(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(safe.toString(), {
      signal: ctrl.signal,
      headers: { Accept: "text/calendar,text/plain,*/*" },
      redirect: "follow",
    });
    if (!res.ok) throw new Error(icsStatusMessage(res.status, url));
    const text = await res.text();
    if (text.length > 2_000_000) throw new Error("Calendar feed too large");
    if (text.startsWith("%PDF-")) {
      throw new Error("That link is a PDF file, not a calendar feed. For a school's PDF calendar, use \"Add a school calendar from a PDF\" and paste the link there.");
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      throw new Error("That link did not return a calendar (it looks like a web page). Use the calendar's secret iCal address.");
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
/**
 * Download a PDF from a public https link (a school calendar). Every redirect is checked like the
 * first link, so a link can't bounce the server to a private address.
 */
export async function fetchPublicPdf(raw: string, maxBytes: number, timeoutMs = 20_000): Promise<Uint8Array> {
  let next = raw;
  for (let hop = 0; hop < 5; hop++) {
    const safe = await assertSafeIcsUrl(next);
    const res = await fetch(safe.toString(), { signal: AbortSignal.timeout(timeoutMs), redirect: "manual", headers: { Accept: "application/pdf,*/*" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      next = new URL(res.headers.get("location")!, safe).toString();
      continue;
    }
    if (!res.ok) throw new Error(`The link answered ${res.status}. Open it in a browser to check it still works.`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > maxBytes) throw new Error("That file is too big (15 MB at most).");
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.length > maxBytes) throw new Error("That file is too big (15 MB at most).");
    return data;
  }
  throw new Error("That link redirects too many times.");
}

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

/** ICS subscriptions must be public HTTPS endpoints (no LAN/metadata SSRF). */
export async function assertSafeIcsUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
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
    if (!res.ok) throw new Error(`Calendar feed returned ${res.status}`);
    const text = await res.text();
    if (text.length > 2_000_000) throw new Error("Calendar feed too large");
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      throw new Error("That link did not return a calendar (it looks like a web page). Use the calendar's secret iCal address.");
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
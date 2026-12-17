import { isIP } from "node:net";

/**
 * One spelling per address: brackets dropped, lower case, IPv6 compressed, and an IPv4 address
 * written inside IPv6 (::ffff:7f00:1 or ::ffff:127.0.0.1) turned back into plain IPv4, so every
 * address rule sees the address it really is.
 */
export function normalizeIp(raw: string): string {
  const v = raw.trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(v) !== 6) return v;
  let canon = v;
  try {
    canon = new URL(`http://[${v}]/`).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return v;
  }
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canon);
  if (mapped) {
    const hi = parseInt(mapped[1]!, 16);
    const lo = parseInt(mapped[2]!, 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return canon;
}

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
}

function inV4(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/") as [string, string];
  const size = 2 ** (32 - Number(bits));
  const start = Math.floor(v4ToInt(base) / size) * size;
  const n = v4ToInt(ip);
  return n >= start && n < start + size;
}

/** The first 16 bits of an IPv6 address (already normalized). */
function v6Head(ip: string): number {
  if (ip.startsWith("::")) return 0;
  return parseInt(ip.split(":")[0]!, 16);
}

/** This machine, "any address", and link-local (where cloud metadata services live). Never a real destination. */
export function isLoopbackOrLinkLocal(raw: string): boolean {
  const ip = normalizeIp(raw);
  if (isIP(ip) === 4) return ["0.0.0.0/8", "127.0.0.0/8", "169.254.0.0/16"].some((c) => inV4(ip, c));
  if (isIP(ip) === 6) return ip === "::" || ip === "::1" || (v6Head(ip) & 0xffc0) === 0xfe80;
  return false;
}

const NOT_PUBLIC_V4 = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
];

/** Anything that isn't a public internet address: home network, this machine, link-local, multicast… */
export function isNonPublicIp(raw: string): boolean {
  const ip = normalizeIp(raw);
  if (isIP(ip) === 4) return NOT_PUBLIC_V4.some((c) => inV4(ip, c));
  if (isIP(ip) === 6) {
    if (isLoopbackOrLinkLocal(ip)) return true;
    const head = v6Head(ip);
    if ((head & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((head & 0xff00) === 0xff00) return true; // multicast
    if (ip.startsWith("::")) return true; // other IPv4-compatible / reserved forms
    if (ip.startsWith("64:ff9b:")) return true; // NAT64 can reach IPv4 private space
    return false;
  }
  return true;
}

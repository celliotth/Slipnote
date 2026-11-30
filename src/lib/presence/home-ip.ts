import ipaddr from "ipaddr.js";

export function parseCsvList(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function clientIpFromRequest(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return normalizeIp(first);
  }
  const real = req.headers.get("x-real-ip");
  if (real) return normalizeIp(real.trim());
  return null;
}

function normalizeIp(ip: string): string | null {
  try {
    const addr = ipaddr.process(ip);
    if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
      return (addr as ipaddr.IPv6).toIPv4Address().toString();
    }
    return addr.toString();
  } catch {
    return null;
  }
}

export function ipMatchesHome(
  ip: string | null,
  homeCidrs: string[],
  homePublicIps: string[],
): boolean {
  if (!ip) return false;
  if (homePublicIps.includes(ip)) return true;
  try {
    const addr = ipaddr.process(ip);
    for (const cidr of homeCidrs) {
      const [range, bits] = cidr.split("/");
      if (!range || !bits) continue;
      const block = ipaddr.parseCIDR(`${range}/${bits}`);
      if (addr.kind() === block[0].kind() && addr.match(block)) return true;
    }
  } catch {
    return false;
  }
  return false;
}
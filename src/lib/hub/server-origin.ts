/**
 * The address the Pi used to reach us, as "http://host:port". Only plain host characters are
 * allowed through, because it ends up inside a shell script.
 */
export function serverOrigin(req: Request): string | null {
  const url = new URL(req.url);
  const proto = (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "")).toLowerCase();
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host") || url.host;
  if (proto !== "http" && proto !== "https") return null;
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:]+\](:\d{1,5})?$/.test(host)) return null;
  return `${proto}://${host}`;
}

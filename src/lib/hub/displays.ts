import crypto from "node:crypto";
import { prisma } from "@/lib/db";

/** Long random secret for a screen's link. Only its hash is stored. */
export function newDisplayToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashDisplayToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function looksLikeDisplayToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{24,64}$/.test(token);
}

const SEEN_EVERY_MS = 5 * 60_000;

/** The display a token belongs to, or null. Notes when it was last seen (at most every few minutes). */
export async function displayForToken(token: string | null | undefined) {
  if (!token || !looksLikeDisplayToken(token)) return null;
  const display = await prisma.hubDisplay.findUnique({ where: { tokenHash: hashDisplayToken(token) } });
  if (!display) return null;
  const now = Date.now();
  if (!display.lastSeenAt || now - display.lastSeenAt.getTime() > SEEN_EVERY_MS) {
    await prisma.hubDisplay
      .update({ where: { id: display.id }, data: { lastSeenAt: new Date(now) } })
      .catch(() => undefined);
  }
  return display;
}

/** The token from the request: ?display=… or the x-hub-display header. */
export function displayTokenFromRequest(req: Request): string | null {
  const url = new URL(req.url);
  return url.searchParams.get("display") ?? req.headers.get("x-hub-display");
}

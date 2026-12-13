import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { displayTokenFromRequest, hashDisplayToken, looksLikeDisplayToken } from "@/lib/hub/displays";

/**
 * For the TV box's watchdog: how long ago its screen last asked SlipNote for anything. Unlike the
 * other screen routes, asking here doesn't count as the screen being seen, so a box can tell a page
 * that stopped working (and restart its browser) from one that is fine.
 */
export async function GET(req: Request) {
  const token = displayTokenFromRequest(req);
  if (!token || !looksLikeDisplayToken(token)) return jsonError("This screen isn't connected", 401);
  const display = await prisma.hubDisplay.findUnique({ where: { tokenHash: hashDisplayToken(token) }, select: { lastSeenAt: true, createdAt: true } });
  if (!display) return jsonError("This screen isn't connected", 401);
  // A screen that never got as far as asking counts from when it was connected.
  const since = display.lastSeenAt ?? display.createdAt;
  const seenAgo = Math.max(0, Math.round((Date.now() - since.getTime()) / 1000));
  return jsonOk({ seenAgo });
}

import { prisma } from "@/lib/db";
import { verifyGuestToken } from "./token";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";

export async function resolveGuestAuth(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const links = await prisma.guestLink.findMany({
    where: { expiresAt: { gt: new Date() } },
    take: 100,
    orderBy: { createdAt: "desc" },
  });
  for (const link of links) {
    if (await verifyGuestToken(token, link.tokenHash)) {
      if (inboundRateLimited(`guest:${link.id}`, 30)) return { error: "rate_limited" as const };
      return { householdId: link.householdId, linkId: link.id };
    }
  }
  return null;
}
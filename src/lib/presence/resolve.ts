import { prisma } from "@/lib/db";
import { effectiveHomeAway, type HomeAway } from "@/lib/delivery/decide";
import { ipMatchesHome, parseCsvList } from "./home-ip";

export async function resolveRecipientHomeAway(
  userId: string,
  requestIp: string | null,
): Promise<HomeAway> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { presence: true, household: true },
  });
  if (!user) return "AWAY";

  const homeCidrs = parseCsvList(user.household.homeCidrs);
  const homePublicIps = parseCsvList(user.household.homePublicIps);
  const detectedHome = ipMatchesHome(requestIp, homeCidrs, homePublicIps);
  const stale = user.household.presenceStaleMinutes;

  const presence = user.presence;
  return effectiveHomeAway({
    detectedHome,
    manualHomeAway: presence?.manualHomeAway ?? null,
    manualUntil: presence?.manualUntil ?? null,
    staleMinutes: stale,
    lastHomeHeartbeatAt: presence?.lastHomeHeartbeatAt ?? null,
  });
}

export async function recordPresenceHeartbeat(userId: string, ip: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { household: true },
  });
  if (!user) return;

  const homeCidrs = parseCsvList(user.household.homeCidrs);
  const homePublicIps = parseCsvList(user.household.homePublicIps);
  const atHome = ipMatchesHome(ip, homeCidrs, homePublicIps);
  const now = new Date();

  await prisma.userPresence.upsert({
    where: { userId },
    create: {
      userId,
      homeAway: atHome ? "HOME" : "AWAY",
      lastHomeHeartbeatAt: atHome ? now : undefined,
      lastSeenIp: ip ?? undefined,
    },
    update: {
      homeAway: atHome ? "HOME" : "AWAY",
      lastSeenIp: ip ?? undefined,
      ...(atHome ? { lastHomeHeartbeatAt: now } : {}),
    },
  });
}
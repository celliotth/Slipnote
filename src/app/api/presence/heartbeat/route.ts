import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { clientIpFromRequest } from "@/lib/presence/home-ip";
import { recordPresenceHeartbeat } from "@/lib/presence/resolve";
import { resolveRecipientHomeAway } from "@/lib/presence/resolve";

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const ip = clientIpFromRequest(req);
  await recordPresenceHeartbeat(auth.session!.userId, ip);
  const homeAway = await resolveRecipientHomeAway(auth.session!.userId, ip);
  return jsonOk({ homeAway, ok: true });
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const body = (await req.json().catch(() => ({}))) as {
    manualHomeAway?: "HOME" | "AWAY" | null;
    hours?: number;
  };
  const { prisma } = await import("@/lib/db");
  const until =
    body.manualHomeAway && body.hours
      ? new Date(Date.now() + body.hours * 3_600_000)
      : body.manualHomeAway
        ? new Date(Date.now() + 24 * 3_600_000)
        : null;

  await prisma.userPresence.upsert({
    where: { userId: auth.session!.userId },
    create: {
      userId: auth.session!.userId,
      manualHomeAway: body.manualHomeAway ?? undefined,
      manualUntil: until ?? undefined,
      homeAway: body.manualHomeAway ?? "AWAY",
    },
    update: {
      manualHomeAway: body.manualHomeAway,
      manualUntil: until,
      ...(body.manualHomeAway ? { homeAway: body.manualHomeAway } : {}),
    },
  });
  return jsonOk({ ok: true });
}
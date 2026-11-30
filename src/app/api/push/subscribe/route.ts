import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { pushConfig } from "@/config/push";

const schema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  if (!pushConfig.enabled) return jsonError("Push not configured", 503);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid subscription", 400);

  await prisma.pushSubscription.upsert({
    where: { endpoint: parsed.data.endpoint },
    create: {
      userId: auth.session!.userId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    },
    update: {
      userId: auth.session!.userId,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    },
  });
  return jsonOk({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const body = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (!body.endpoint) return jsonError("Missing endpoint", 400);
  await prisma.pushSubscription.deleteMany({
    where: { userId: auth.session!.userId, endpoint: body.endpoint },
  });
  return jsonOk({ ok: true });
}
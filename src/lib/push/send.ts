import * as webpush from "web-push";
import { pushConfig } from "@/config/push";
import { prisma } from "@/lib/db";
import { getPublicAppUrl } from "@/lib/public-url";
import { logEvent } from "@/lib/log";

function configureWebPush() {
  if (!pushConfig.enabled) return false;
  webpush.setVapidDetails(
    pushConfig.vapidSubject,
    pushConfig.vapidPublicKey,
    pushConfig.vapidPrivateKey,
  );
  return true;
}

export async function pushToUser(
  userId: string,
  payload: { title: string; body: string; url: string },
): Promise<number> {
  if (!configureWebPush()) return 0;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  let sent = 0;
  const base = getPublicAppUrl() ?? "";
  const url = payload.url.startsWith("http") ? payload.url : `${base}${payload.url}`;

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: payload.title,
          body: payload.body,
          url,
        }),
      );
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
      }
      // Say why a notification did not arrive (never the device address, which is private).
      logEvent(
        "warn",
        "push",
        status === 404 || status === 410 ? "A device stopped accepting notifications and was removed" : "A notification could not be delivered",
        status ? `the push service answered ${status}` : err instanceof Error ? err.message : String(err),
      );
    }
  }
  return sent;
}

export async function pushToHousehold(
  householdId: string,
  payload: { title: string; body: string; url: string },
): Promise<number> {
  const users = await prisma.user.findMany({
    where: { householdId },
    select: { id: true },
  });
  let total = 0;
  for (const u of users) {
    total += await pushToUser(u.id, payload);
  }
  return total;
}
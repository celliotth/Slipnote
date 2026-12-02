import { prisma } from "@/lib/db";
import { pushToUser } from "@/lib/push/send";
import { logEvent } from "@/lib/log";

const lastAlert = new Map<string, number>();
const QUIET_MS = 30 * 60_000;

/** Tell the admins a slip is stuck on hold. At most one alert per household per 30 minutes. */
export async function alertSlipHeld(householdId: string, label: string): Promise<void> {
  const last = lastAlert.get(householdId) ?? 0;
  if (Date.now() - last < QUIET_MS) return;
  lastAlert.set(householdId, Date.now());
  const admins = await prisma.user.findMany({ where: { householdId, role: "ADMIN" }, select: { id: true } });
  let sent = 0;
  for (const a of admins) {
    sent += await pushToUser(a.id, {
      title: "A slip is stuck on hold",
      body: `"${label}" could not print. Check the printer, then restart it from the Print screen.`,
      url: "/settings",
    }).catch(() => 0);
  }
  logEvent(sent > 0 ? "info" : "warn", "push", "Told the admins a slip is on hold", sent > 0 ? `${sent} notification(s) sent` : "no notification sent (no admin has notifications turned on)");
}

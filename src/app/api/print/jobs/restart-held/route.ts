import { PrintJobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

/** Restart every slip that is on hold, for after the printer problem has been fixed. */
export async function POST() {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const res = await prisma.printJob.updateMany({
    where: { householdId: auth.session!.householdId, status: PrintJobStatus.HELD },
    data: { status: PrintJobStatus.QUEUED, attempts: 0, nextAttemptAt: null, error: null },
  });
  logEvent("info", "print", `Restarted ${res.count} held print job(s)`);
  return jsonOk({ restarted: res.count });
}

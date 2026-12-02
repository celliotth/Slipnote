import { PrintJobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

/** Put a held or failed slip back in the queue with a fresh set of tries. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const res = await prisma.printJob.updateMany({
    where: {
      id,
      householdId: auth.session!.householdId,
      status: { in: [PrintJobStatus.HELD, PrintJobStatus.FAILED] },
    },
    data: { status: PrintJobStatus.QUEUED, attempts: 0, nextAttemptAt: null, error: null },
  });
  if (res.count === 0) return jsonError("Only a held or failed slip can be restarted", 404);
  logEvent("info", "print", "Restarted a print job", id);
  return jsonOk({ ok: true });
}

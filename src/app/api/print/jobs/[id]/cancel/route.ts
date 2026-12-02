import { PrintJobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

/** Stop a slip that is waiting, being sent, or failing and being retried. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const res = await prisma.printJob.updateMany({
    where: {
      id,
      householdId: auth.session!.householdId,
      status: { in: [PrintJobStatus.QUEUED, PrintJobStatus.PRINTING, PrintJobStatus.FAILED, PrintJobStatus.HELD] },
    },
    data: { status: PrintJobStatus.CANCELLED, error: null },
  });
  if (res.count === 0) return jsonError("That job has already finished or doesn't exist", 404);
  logEvent("info", "print", "Cancelled a print job", id);
  return jsonOk({ ok: true });
}

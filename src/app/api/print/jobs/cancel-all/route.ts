import { PrintJobStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

/** Cancel everything that has not printed yet. */
export async function POST() {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const res = await prisma.printJob.updateMany({
    where: {
      householdId: auth.session!.householdId,
      status: { in: [PrintJobStatus.QUEUED, PrintJobStatus.PRINTING, PrintJobStatus.FAILED] },
    },
    data: { status: PrintJobStatus.CANCELLED, error: null },
  });
  return jsonOk({ cancelled: res.count });
}

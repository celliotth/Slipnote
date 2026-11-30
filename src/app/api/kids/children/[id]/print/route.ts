import { formatChoreSlipReceipt } from "@slipnote/print-engine";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const child = await prisma.childProfile.findFirst({
    where: { id, householdId: auth.session!.householdId },
    include: { chores: { where: { active: true } } },
  });
  if (!child) return jsonError("Not found", 404);

  const columns = await resolvePrintColumns(auth.session!.householdId);
  const receipt = formatChoreSlipReceipt({
    childName: child.name,
    columns,
    chores: child.chores.map((c) => ({ title: c.title, points: c.points })),
  });
  const jobId = await enqueueReceipt(
    auth.session!.householdId,
    null,
    `${child.name} chore slip`,
    receipt,
  );
  return jsonOk({ jobId, receipt });
}
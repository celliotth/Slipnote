import { PrintJobStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { logEvent } from "@/lib/log";

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  host: z.string().min(1).max(120).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  enabled: z.boolean().optional(),
  lowPaperThreshold: z.number().int().min(1).max(1_000_000).nullable().optional(),
  role: z.enum(["DEFAULT", "KITCHEN", "OFFICE"]).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.printer.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid printer", 400);

  const printer = await prisma.printer.update({
    where: { id },
    data: parsed.data,
  });
  return jsonOk({ printer });
}

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const householdId = auth.session!.householdId;
  const existing = await prisma.printer.findFirst({ where: { id, householdId } });
  if (!existing) return jsonError("Not found", 404);

  // Anything still waiting for this printer is cancelled; otherwise it would
  // quietly print on a different printer once this one is gone.
  const [cancelled] = await prisma.$transaction([
    prisma.printJob.updateMany({
      where: {
        householdId,
        printerId: id,
        status: { in: [PrintJobStatus.QUEUED, PrintJobStatus.PRINTING, PrintJobStatus.FAILED, PrintJobStatus.HELD] },
      },
      data: { status: PrintJobStatus.CANCELLED, error: null },
    }),
    prisma.printer.delete({ where: { id } }),
  ]);
  logEvent("info", "printer", `Removed printer ${existing.name}`, `${existing.host}:${existing.port}; ${cancelled.count} job(s) cancelled`);
  return jsonOk({ ok: true, cancelledJobs: cancelled.count });
}

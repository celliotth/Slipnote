import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.printer.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);

  const printer = await prisma.printer.update({
    where: { id },
    data: { paperUsageCounter: 0 },
  });
  return jsonOk({ printer });
}
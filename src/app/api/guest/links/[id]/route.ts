import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const row = await prisma.guestLink.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!row) return jsonError("Not found", 404);
  await prisma.guestLink.delete({ where: { id } });
  return jsonOk({ ok: true });
}
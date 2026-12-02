import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const r = await prisma.reward.updateMany({ where: { id, householdId: auth.session!.householdId, active: true }, data: { active: false } });
  if (r.count === 0) return jsonError("Not found", 404);
  return jsonOk({ ok: true });
}

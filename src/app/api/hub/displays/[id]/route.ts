import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";

type Params = { params: Promise<{ id: string }> };

/** Remove a screen: its link stops working at its next refresh. */
export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const { id } = await params;
  const { count } = await prisma.hubDisplay.deleteMany({ where: { id, householdId: auth.session.householdId } });
  if (!count) return jsonError("Not found", 404);
  return jsonOk({ ok: true });
}

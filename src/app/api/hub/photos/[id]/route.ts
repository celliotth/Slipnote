import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { deleteUploadedHubPhoto } from "@/lib/hub/photos";

type Params = { params: Promise<{ id: string }> };

/** An admin can remove any uploaded photo; anyone else only the ones they added. */
export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const me = await prisma.user.findUnique({ where: { id: auth.session!.userId }, select: { role: true } });
  if (!me) return jsonError("Not found", 404);
  const ok = await deleteUploadedHubPhoto(
    auth.session!.householdId,
    id,
    me.role === "ADMIN" ? undefined : auth.session!.userId,
  );
  return ok ? jsonOk({ ok: true }) : jsonError(me.role === "ADMIN" ? "Not found" : "You can remove only photos you added", 404);
}

import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;

  const note = await prisma.surpriseNote.findFirst({
    where: { id, senderId: auth.session!.userId },
  });
  if (!note) return jsonError("Not found", 404);

  await prisma.surpriseNote.update({
    where: { id },
    data: { revokedAt: new Date() },
  });
  return jsonOk({ ok: true });
}
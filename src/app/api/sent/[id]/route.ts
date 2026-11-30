import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const note = await prisma.sentNote.findFirst({
    where: {
      id,
      householdId: auth.session!.householdId,
      OR: [{ recipientId: auth.session!.userId }, { senderId: auth.session!.userId }],
    },
    include: {
      sender: { select: { name: true } },
      recipient: { select: { name: true } },
    },
  });
  if (!note) return jsonError("Not found", 404);

  if (note.recipientId === auth.session!.userId && !note.readAt) {
    await prisma.sentNote.update({ where: { id }, data: { readAt: new Date() } });
  }

  return jsonOk({ note });
}
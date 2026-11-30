import { z } from "zod";
import { prisma } from "@/lib/db";
import { canReadNote } from "@/lib/visibility";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  title: z.string().max(80).optional(),
  body: z.string().max(2000).optional(),
  visibility: z.enum(["shared", "private"]).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid update", 400);

  const note = await prisma.note.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!note) return jsonError("Not found", 404);
  if (note.authorId !== auth.session!.userId) {
    return jsonError("Only the author can edit this note", 403);
  }

  const updated = await prisma.note.update({
    where: { id },
    data: {
      title: parsed.data.title,
      body: parsed.data.body,
      visibility:
        parsed.data.visibility === "private"
          ? "PRIVATE"
          : parsed.data.visibility === "shared"
            ? "SHARED"
            : undefined,
    },
  });
  return jsonOk({ note: updated });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const note = await prisma.note.findFirst({
    where: { id, householdId: auth.session!.householdId },
    include: { author: { select: { id: true, name: true } } },
  });
  if (!note || !canReadNote(note, auth.session!.userId)) {
    return jsonError("Not found", 404);
  }
  return jsonOk({ note });
}
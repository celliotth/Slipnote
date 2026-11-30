import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  title: z.string().max(120).optional(),
  body: z.string().min(1).max(4000).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid update", 400);

  const existing = await prisma.scheduledNote.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);

  const note = await prisma.scheduledNote.update({
    where: { id },
    data: parsed.data,
  });
  return jsonOk({ note });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;

  const existing = await prisma.scheduledNote.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);

  await prisma.scheduledNote.delete({ where: { id } });
  return jsonOk({ ok: true });
}
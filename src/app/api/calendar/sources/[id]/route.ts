import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  visibility: z.enum(["SHARED", "PRIVATE"]).optional(),
  color: z.string().regex(/^(#[0-9a-fA-F]{6})?$/).optional(),
  showOnHub: z.boolean().optional(),
  hubKind: z.enum(["", "lunch", "school"]).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid update", 400);

  const existing = await prisma.calendarSource.findFirst({
    where: { id, userId: auth.session!.userId },
  });
  if (!existing) return jsonError("Not found", 404);

  const source = await prisma.calendarSource.update({
    where: { id },
    data: parsed.data,
    select: {
      id: true,
      label: true,
      type: true,
      visibility: true,
      lastSyncAt: true,
      syncError: true,
      color: true,
      showOnHub: true,
      hubKind: true,
    },
  });
  return jsonOk({ source });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const existing = await prisma.calendarSource.findFirst({
    where: { id, userId: auth.session!.userId },
  });
  if (!existing) return jsonError("Not found", 404);
  await prisma.calendarSource.delete({ where: { id } });
  return jsonOk({ ok: true });
}
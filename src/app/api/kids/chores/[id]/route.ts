import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { normalizeDays } from "@/lib/kids/schedule";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  points: z.number().int().min(0).max(100).optional(),
  days: z.array(z.number().int().min(1).max(7)).optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid chore", 400);
  const chore = await prisma.choreAssignment.findFirst({ where: { id, householdId: auth.session!.householdId, active: true } });
  if (!chore) return jsonError("Not found", 404);
  const updated = await prisma.choreAssignment.update({
    where: { id },
    data: {
      ...(parsed.data.title ? { title: parsed.data.title } : {}),
      ...(parsed.data.points !== undefined ? { points: parsed.data.points } : {}),
      ...(parsed.data.days ? { days: normalizeDays(parsed.data.days) } : {}),
    },
  });
  return jsonOk({ chore: updated });
}

/** Remove a chore. Its history stays, so points already earned are kept. */
export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const r = await prisma.choreAssignment.updateMany({
    where: { id, householdId: auth.session!.householdId, active: true },
    data: { active: false },
  });
  if (r.count === 0) return jsonError("Not found", 404);
  return jsonOk({ ok: true });
}

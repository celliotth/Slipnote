import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  host: z.string().min(1).max(120).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  enabled: z.boolean().optional(),
  lowPaperThreshold: z.number().int().min(1).max(1_000_000).nullable().optional(),
  role: z.enum(["DEFAULT", "KITCHEN", "OFFICE"]).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.printer.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid printer", 400);

  const printer = await prisma.printer.update({
    where: { id },
    data: parsed.data,
  });
  return jsonOk({ printer });
}
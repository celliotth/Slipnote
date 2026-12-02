import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { hashPassword } from "@/lib/auth/password";
import { logEvent } from "@/lib/log";

const patchSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  /** A new check-off PIN (4 to 8 digits), or null to turn the PIN off. */
  pin: z.string().regex(/^\d{4,8}$/, "A PIN is 4 to 8 digits").nullable().optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.childProfile.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid child", 400);
  }
  let pinHash = undefined as string | null | undefined;
  if (parsed.data.pin !== undefined) {
    pinHash = parsed.data.pin ? await hashPassword(parsed.data.pin) : null;
  }
  const child = await prisma.childProfile.update({
    where: { id },
    data: {
      name: parsed.data.name,
      ...(pinHash !== undefined ? { pinHash } : {}),
    },
  });
  if (pinHash !== undefined) {
    logEvent("info", "kids", `The check-off PIN for ${child.name} was ${pinHash ? "changed" : "turned off"}`);
  }
  return jsonOk({ child: { id: child.id, name: child.name, hasPin: Boolean(child.pinHash) } });
}

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.childProfile.findFirst({
    where: { id, householdId: auth.session!.householdId },
  });
  if (!existing) return jsonError("Not found", 404);
  await prisma.childProfile.delete({ where: { id } });
  return jsonOk({ ok: true });
}
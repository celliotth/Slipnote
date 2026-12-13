import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { hashDisplayToken, newDisplayToken } from "@/lib/hub/displays";

const schema = z.object({ name: z.string().trim().min(1).max(60) });

/** Add a screen. The secret link is shown once, here; only its hash is kept. */
export async function POST(req: Request) {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Give the screen a name", 400);
  const count = await prisma.hubDisplay.count({ where: { householdId: auth.session.householdId } });
  if (count >= 20) return jsonError("That's a lot of screens. Remove one first.", 400);
  const token = newDisplayToken();
  const display = await prisma.hubDisplay.create({
    data: { householdId: auth.session.householdId, name: parsed.data.name, tokenHash: hashDisplayToken(token) },
    select: { id: true, name: true, lastSeenAt: true, createdAt: true },
  });
  return jsonOk({ display, token });
}

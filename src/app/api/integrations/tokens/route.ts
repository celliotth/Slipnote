import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { generateApiTokenPlain, hashApiToken } from "@/lib/integrations/token";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const tokens = await prisma.apiToken.findMany({
    where: { householdId: auth.session!.householdId },
    select: { id: true, label: true, scopes: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });
  return jsonOk({ tokens });
}

const createSchema = z.object({
  label: z.string().min(1).max(80),
  scopes: z.array(z.enum(["print_note", "print_today", "add_todo"])).min(1),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid token", 400);
  const plain = generateApiTokenPlain();
  const tokenHash = await hashApiToken(plain);
  const row = await prisma.apiToken.create({
    data: {
      householdId: auth.session!.householdId,
      userId: auth.session!.userId,
      label: parsed.data.label,
      tokenHash,
      scopes: parsed.data.scopes.join(","),
    },
  });
  return jsonOk({ token: { id: row.id, label: row.label, scopes: row.scopes }, plainToken: plain });
}
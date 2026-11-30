import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { generateGuestTokenPlain, hashGuestToken } from "@/lib/guest/token";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const links = await prisma.guestLink.findMany({
    where: { householdId: auth.session!.householdId },
    select: { id: true, label: true, expiresAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return jsonOk({ links });
}

const createSchema = z.object({
  label: z.string().max(80).optional(),
  expiresInHours: z.number().int().min(1).max(720).default(168),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid link", 400);
  const plain = generateGuestTokenPlain();
  const tokenHash = await hashGuestToken(plain);
  const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 3_600_000);
  const link = await prisma.guestLink.create({
    data: {
      householdId: auth.session!.householdId,
      label: parsed.data.label ?? "Guest",
      tokenHash,
      expiresAt,
    },
  });
  return jsonOk({ link: { id: link.id, expiresAt: link.expiresAt }, plainToken: plain });
}
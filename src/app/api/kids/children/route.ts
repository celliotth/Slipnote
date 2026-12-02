import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { parseDays } from "@/lib/kids/schedule";
import { hashPassword } from "@/lib/auth/password";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const children = await prisma.childProfile.findMany({
    where: { householdId: auth.session!.householdId },
    include: {
      chores: { where: { active: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({
    children: children.map((c) => ({
      id: c.id,
      name: c.name,
      points: c.points,
      streak: c.streak,
      hasPin: Boolean(c.pinHash),
      chores: c.chores.map((ch) => ({
        id: ch.id,
        title: ch.title,
        points: ch.points,
        days: parseDays(ch.days),
      })),
    })),
  });
}

const createSchema = z.object({
  name: z.string().min(1).max(40),
  /** Leave out for no check-off PIN (the default). */
  pin: z.string().regex(/^\d{4,8}$/, "A PIN is 4 to 8 digits").optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid child", 400);
  const pinHash = parsed.data.pin ? await hashPassword(parsed.data.pin) : null;
  const child = await prisma.childProfile.create({
    data: {
      householdId: auth.session!.householdId,
      name: parsed.data.name,
      pinHash,
    },
  });
  return jsonOk({
    child: { id: child.id, name: child.name, points: child.points, streak: child.streak, hasPin: Boolean(pinHash) },
  });
}
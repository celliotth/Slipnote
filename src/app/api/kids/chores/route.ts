import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { normalizeDays } from "@/lib/kids/schedule";

const createSchema = z.object({
  childId: z.string().min(1),
  title: z.string().min(1).max(120),
  points: z.number().int().min(0).max(100).default(5),
  /** ISO weekdays, 1 = Monday. Leave out for every day. */
  days: z.array(z.number().int().min(1).max(7)).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid chore", 400);
  const child = await prisma.childProfile.findFirst({
    where: { id: parsed.data.childId, householdId: auth.session!.householdId },
  });
  if (!child) return jsonError("Child not found", 404);
  const chore = await prisma.choreAssignment.create({
    data: {
      householdId: auth.session!.householdId,
      childId: child.id,
      title: parsed.data.title,
      points: parsed.data.points,
      ...(parsed.data.days ? { days: normalizeDays(parsed.data.days) } : {}),
    },
  });
  return jsonOk({ chore });
}
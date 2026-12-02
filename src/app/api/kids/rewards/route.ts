import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const [rewards, recent] = await Promise.all([
    prisma.reward.findMany({ where: { householdId: auth.session!.householdId, active: true }, orderBy: { cost: "asc" } }),
    prisma.rewardRedemption.findMany({
      where: { child: { householdId: auth.session!.householdId } },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { child: { select: { name: true } } },
    }),
  ]);
  return jsonOk({
    rewards: rewards.map((r) => ({ id: r.id, title: r.title, cost: r.cost })),
    recent: recent.map((r) => ({ id: r.id, title: r.title, cost: r.cost, childName: r.child.name, createdAt: r.createdAt.toISOString() })),
  });
}

const createSchema = z.object({ title: z.string().min(1).max(80), cost: z.number().int().min(1).max(100000) });

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Give the reward a name and a point cost", 400);
  const reward = await prisma.reward.create({ data: { householdId: auth.session!.householdId, ...parsed.data } });
  return jsonOk({ reward: { id: reward.id, title: reward.title, cost: reward.cost } });
}

import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { applyRecurringResets } from "@/lib/todos/apply-recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  await applyRecurringResets(auth.session!.householdId);
  const lists = await prisma.todoList.findMany({
    where: listWhereVisibleToUser(auth.session!.householdId, auth.session!.userId),
    include: {
      items: {
        orderBy: [{ status: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
        include: { assignee: { select: { id: true, name: true } } },
      },
    },
    orderBy: { sortOrder: "asc" },
  });
  return jsonOk({ lists });
}

const createSchema = z.object({ title: z.string().min(1).max(120) });

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid list title", 400);
  const list = await prisma.todoList.create({
    data: {
      householdId: auth.session!.householdId,
      title: parsed.data.title,
      ownerUserId: auth.session!.userId,
    },
  });
  return jsonOk({ list });
}
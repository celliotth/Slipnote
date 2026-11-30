import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const schema = z.object({
  listId: z.string(),
  title: z.string().min(1).max(200),
  dueAt: z.string().datetime().optional().nullable(),
  recurring: z.enum(["daily", "weekly", "monthly"]).optional().nullable(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid item", 400);

  const list = await prisma.todoList.findFirst({
    where: { id: parsed.data.listId, householdId: auth.session!.householdId },
  });
  if (!list) return jsonError("List not found", 404);

  const item = await prisma.todoItem.create({
    data: {
      listId: list.id,
      title: parsed.data.title,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      recurring: parsed.data.recurring ?? null,
    },
  });
  return jsonOk({ item });
}
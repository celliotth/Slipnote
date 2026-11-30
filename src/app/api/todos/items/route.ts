import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { applyRecurringResets } from "@/lib/todos/apply-recurrence";
import { itemVisibleListWhere, listWhereVisibleToUser } from "@/lib/visibility";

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
    where: {
      id: parsed.data.listId,
      ...listWhereVisibleToUser(auth.session!.householdId, auth.session!.userId),
    },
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

/** Flat household items for Open / Done / All inbox view */
export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  await applyRecurringResets(auth.session!.householdId);

  const url = new URL(req.url);
  const filter = url.searchParams.get("filter") ?? "all";

  const listFilter = listWhereVisibleToUser(
    auth.session!.householdId,
    auth.session!.userId,
  );
  const whereBase = { list: listFilter };
  const where =
    filter === "open"
      ? { ...whereBase, done: false }
      : filter === "done"
        ? { ...whereBase, done: true }
        : whereBase;

  const items = await prisma.todoItem.findMany({
    where,
    include: {
      list: { select: { id: true, title: true } },
      completions: {
        orderBy: { completedAt: "desc" },
        take: 1,
        include: { user: { select: { name: true } } },
      },
    },
    orderBy: [{ done: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
  });

  const counts = {
    open: await prisma.todoItem.count({ where: { ...whereBase, done: false } }),
    done: await prisma.todoItem.count({ where: { ...whereBase, done: true } }),
    all: await prisma.todoItem.count({ where: whereBase }),
  };

  return jsonOk({
    counts,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      done: item.done,
      dueAt: item.dueAt,
      doneAt: item.doneAt,
      streak: item.streak,
      recurring: item.recurring,
      listId: item.list.id,
      listTitle: item.list.title,
      completedBy:
        item.done && item.completions[0]?.user?.name
          ? item.completions[0].user.name
          : null,
      completedAt: item.completions[0]?.completedAt ?? item.doneAt,
    })),
  });
}
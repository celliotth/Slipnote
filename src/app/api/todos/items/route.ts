import { z } from "zod";
import { tidyTitle } from "@/lib/text/clean";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { applyRecurringResets } from "@/lib/todos/apply-recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";
import { isItemComplete } from "@/lib/todos/status";
import { guessShoppingAisle } from "@/lib/shopping/aisle";

const schema = z.object({
  listId: z.string(),
  title: z.string().min(1).max(200),
  dueAt: z.string().datetime().optional().nullable(),
  recurring: z.enum(["daily", "weekly", "monthly"]).optional().nullable(),
  assigneeId: z.string().optional().nullable(),
  shoppingAisle: z.string().max(80).optional().nullable(),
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

  if (parsed.data.assigneeId) {
    const assignee = await prisma.user.findFirst({
      where: { id: parsed.data.assigneeId, householdId: auth.session!.householdId },
    });
    if (!assignee) return jsonError("Invalid assignee", 400);
  }

  const aisle =
    list.kind === "SHOPPING"
      ? parsed.data.shoppingAisle?.trim() || guessShoppingAisle(parsed.data.title)
      : parsed.data.shoppingAisle?.trim() || null;

  const item = await prisma.todoItem.create({
    data: {
      listId: list.id,
      title: tidyTitle(parsed.data.title),
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      recurring: parsed.data.recurring ?? null,
      assigneeId: parsed.data.assigneeId ?? null,
      shoppingAisle: aisle,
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
      ? { ...whereBase, status: { not: "DONE" as const } }
      : filter === "done"
        ? { ...whereBase, status: "DONE" as const }
        : whereBase;

  const items = await prisma.todoItem.findMany({
    where,
    include: {
      list: { select: { id: true, title: true, visibility: true } },
      assignee: { select: { id: true, name: true } },
      completions: {
        orderBy: { completedAt: "desc" },
        take: 1,
        include: { user: { select: { name: true } } },
      },
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
  });

  const counts = {
    open: await prisma.todoItem.count({
      where: { ...whereBase, status: { not: "DONE" } },
    }),
    done: await prisma.todoItem.count({ where: { ...whereBase, status: "DONE" } }),
    all: await prisma.todoItem.count({ where: whereBase }),
  };

  return jsonOk({
    counts,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      done: isItemComplete(item.status),
      dueAt: item.dueAt,
      doneAt: item.doneAt,
      streak: item.streak,
      recurring: item.recurring,
      listId: item.list.id,
      listTitle: item.list.title,
      listVisibility: item.list.visibility,
      assignee: item.assignee,
      completedBy:
        isItemComplete(item.status) && item.completions[0]?.user?.name
          ? item.completions[0].user.name
          : null,
      completedAt: item.completions[0]?.completedAt ?? item.doneAt,
    })),
  });
}
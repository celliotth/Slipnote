import type { Prisma, Visibility } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { applyRecurringResets } from "@/lib/todos/apply-recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";
import { isItemComplete } from "@/lib/todos/status";

export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  await applyRecurringResets(auth.session!.householdId);

  const url = new URL(req.url);
  const listId = url.searchParams.get("listId");
  const assigneeId = url.searchParams.get("assigneeId");
  const visibility = url.searchParams.get("visibility") as Visibility | "all" | null;

  let listWhere: Prisma.TodoListWhereInput = listWhereVisibleToUser(
    auth.session!.householdId,
    auth.session!.userId,
  );
  if (visibility === "SHARED" || visibility === "PRIVATE") {
    listWhere = {
      AND: [
        listWhere,
        { visibility },
        ...(visibility === "PRIVATE"
          ? [{ ownerUserId: auth.session!.userId }]
          : []),
      ],
    };
  }

  const where: Prisma.TodoItemWhereInput = {
    list: listWhere,
    ...(listId ? { listId } : {}),
    ...(assigneeId === "unassigned"
      ? { assigneeId: null }
      : assigneeId
        ? { assigneeId }
        : {}),
  };

  const items = await prisma.todoItem.findMany({
    where,
    include: {
      list: { select: { id: true, title: true, visibility: true } },
      assignee: { select: { id: true, name: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { dueAt: "asc" }, { createdAt: "asc" }],
  });

  const members = await prisma.user.findMany({
    where: { householdId: auth.session!.householdId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const lists = await prisma.todoList.findMany({
    where: listWhere,
    select: { id: true, title: true, visibility: true },
    orderBy: { title: "asc" },
  });

  return jsonOk({
    members,
    lists,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      done: isItemComplete(item.status),
      dueAt: item.dueAt,
      listId: item.list.id,
      listTitle: item.list.title,
      listVisibility: item.list.visibility,
      assignee: item.assignee,
    })),
  });
}
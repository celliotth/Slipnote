import type { Prisma, PrismaClient, TodoList } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

const SHOPPING_LIST_TITLE = "Shopping";

export async function getOrCreateShoppingList(
  db: DbClient,
  householdId: string,
): Promise<TodoList> {
  const existing = await db.todoList.findFirst({
    where: { householdId, kind: "SHOPPING" },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;
  return db.todoList.create({
    data: {
      householdId,
      title: SHOPPING_LIST_TITLE,
      kind: "SHOPPING",
      visibility: "SHARED",
    },
  });
}
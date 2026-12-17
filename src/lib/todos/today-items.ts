import { endOfDay, startOfDay } from "date-fns";
import { prisma } from "@/lib/db";
import { listWhereVisibleToUser } from "@/lib/visibility";
import { itemDoneForPrint } from "./status";
import type { TodoItem } from "@prisma/client";

export type TodayTodoRow = Pick<TodoItem, "id" | "title" | "dueAt" | "status">;

export function sortTodayOpenItems(items: TodayTodoRow[], now = new Date()): TodayTodoRow[] {
  const dayStart = startOfDay(now).getTime();
  return [...items].sort((a, b) => {
    const aOver = a.dueAt && a.dueAt.getTime() < dayStart;
    const bOver = b.dueAt && b.dueAt.getTime() < dayStart;
    if (aOver !== bOver) return aOver ? -1 : 1;
    const aDue = a.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bDue = b.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (aDue !== bDue) return aDue - bDue;
    return a.title.localeCompare(b.title);
  });
}

export function todayOpenItemWhere(householdId: string, userId: string, now = new Date()) {
  const end = endOfDay(now);
  return {
    list: listWhereVisibleToUser(householdId, userId),
    status: { not: "DONE" as const },
    OR: [{ dueAt: null }, { dueAt: { lte: end } }],
    // A personal slip is "for" one person: their own tasks and ones nobody owns, not other people's.
    AND: [{ OR: [{ assigneeId: null }, { assigneeId: userId }] }],
  };
}

export async function fetchTodayOpenItems(
  householdId: string,
  userId: string,
  now = new Date(),
): Promise<TodayTodoRow[]> {
  const items = await prisma.todoItem.findMany({
    where: todayOpenItemWhere(householdId, userId, now),
    select: { id: true, title: true, dueAt: true, status: true },
  });
  return sortTodayOpenItems(items, now);
}

/**
 * Open tasks due on another day (between `startUtc` and `endUtc`), for a slip about that day.
 * Unlike today's slip, undated and overdue tasks are left out: they belong to today.
 */
export async function fetchOpenItemsDueBetween(
  householdId: string,
  userId: string,
  startUtc: Date,
  endUtc: Date,
): Promise<TodayTodoRow[]> {
  const items = await prisma.todoItem.findMany({
    where: {
      list: listWhereVisibleToUser(householdId, userId),
      status: { not: "DONE" },
      dueAt: { gte: startUtc, lte: endUtc },
      AND: [{ OR: [{ assigneeId: null }, { assigneeId: userId }] }],
    },
    select: { id: true, title: true, dueAt: true, status: true },
  });
  return sortTodayOpenItems(items, startUtc);
}

/** Scheduled household slip: shared lists only (no private lists). */
export async function fetchTodayOpenItemsForHousehold(
  householdId: string,
  now = new Date(),
): Promise<TodayTodoRow[]> {
  const end = endOfDay(now);
  const items = await prisma.todoItem.findMany({
    where: {
      list: { householdId, visibility: "SHARED" },
      status: { not: "DONE" },
      OR: [{ dueAt: null }, { dueAt: { lte: end } }],
    },
    select: { id: true, title: true, dueAt: true, status: true },
  });
  return sortTodayOpenItems(items, now);
}

/** Open shared tasks for today with who they are assigned to (private lists never appear). */
export async function fetchTodayOpenItemsWithAssignee(
  householdId: string,
  now = new Date(),
): Promise<(TodayTodoRow & { assigneeId: string | null })[]> {
  const end = endOfDay(now);
  const items = await prisma.todoItem.findMany({
    where: {
      list: { householdId, visibility: "SHARED" },
      status: { not: "DONE" },
      OR: [{ dueAt: null }, { dueAt: { lte: end } }],
    },
    select: { id: true, title: true, dueAt: true, status: true, assigneeId: true },
  });
  const sorted = sortTodayOpenItems(items, now) as typeof items;
  return sorted;
}

export function todayRowsForReceipt(items: TodayTodoRow[]) {
  return items.map((i) => ({
    title: i.title,
    done: itemDoneForPrint(i.status),
    dueAt: i.dueAt,
  }));
}
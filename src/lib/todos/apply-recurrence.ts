import { prisma } from "@/lib/db";
import { computeRecurrenceResets } from "./recurrence";

export async function applyRecurringResets(householdId?: string): Promise<number> {
  const items = await prisma.todoItem.findMany({
    where: {
      recurring: { not: null },
      done: true,
      ...(householdId ? { list: { householdId } } : {}),
    },
    select: { id: true, done: true, dueAt: true, recurring: true, doneAt: true },
  });

  const patches = computeRecurrenceResets(items);
  for (const p of patches) {
    await prisma.todoItem.update({
      where: { id: p.id },
      data: { done: p.done, dueAt: p.dueAt },
    });
  }
  return patches.length;
}
import { prisma } from "@/lib/db";
import { computeRecurrenceResets } from "./recurrence";

export async function applyRecurringResets(householdId?: string): Promise<number> {
  const items = await prisma.todoItem.findMany({
    where: {
      recurring: { not: null },
      status: "DONE",
      ...(householdId ? { list: { householdId } } : {}),
    },
    select: { id: true, status: true, dueAt: true, recurring: true, doneAt: true },
  });

  const patches = computeRecurrenceResets(items);
  for (const p of patches) {
    await prisma.todoItem.update({
      where: { id: p.id },
      data: { status: p.status, dueAt: p.dueAt },
    });
  }
  return patches.length;
}
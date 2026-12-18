import { prisma } from "@/lib/db";
import { computeRecurrenceResets, DEFAULT_TIME_ZONE } from "./recurrence";

export async function applyRecurringResets(householdId?: string): Promise<number> {
  const items = await prisma.todoItem.findMany({
    where: {
      recurring: { not: null },
      status: "DONE",
      ...(householdId ? { list: { householdId } } : {}),
    },
    select: {
      id: true,
      status: true,
      dueAt: true,
      recurring: true,
      doneAt: true,
      list: { select: { household: { select: { timeZone: true } } } },
    },
  });

  // Each household's own midnight decides when its daily / weekly / monthly items open again.
  const byZone = new Map<string, typeof items>();
  for (const item of items) {
    const zone = item.list.household?.timeZone || DEFAULT_TIME_ZONE;
    const group = byZone.get(zone);
    if (group) group.push(item);
    else byZone.set(zone, [item]);
  }
  const now = new Date();
  let count = 0;
  for (const [zone, rows] of byZone) {
    for (const p of computeRecurrenceResets(rows, now, zone)) {
      await prisma.todoItem.update({
        where: { id: p.id },
        data: { status: p.status, dueAt: p.dueAt },
      });
      count++;
    }
  }
  return count;
}

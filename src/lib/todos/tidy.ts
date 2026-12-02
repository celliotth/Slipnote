import { prisma } from "@/lib/db";

const KEEP_DAYS = 7;

/**
 * Finished tasks stay in the Completed list for a week, then are removed so lists stay small.
 * Recurring tasks are kept (they reset themselves). Only tasks finished more than a week ago go,
 * so "Good job completing N tasks yesterday" is unaffected.
 */
export async function tidyOldCompletedTasks(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const r = await prisma.todoItem.deleteMany({
    where: { status: "DONE", recurring: null, doneAt: { lt: cutoff } },
  });
  return r.count;
}

import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { DEFAULT_TIME_ZONE, dueAfterCompletion, parseRecurringRule } from "@/lib/todos/recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";
import { isItemComplete } from "@/lib/todos/status";
import type { TodoStatus } from "@prisma/client";

const patchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "ON_HOLD", "DONE"]).optional(),
  assigneeId: z.string().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  /** @deprecated use status */
  done: z.boolean().optional(),
  shoppingAisle: z.string().max(80).nullable().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid update", 400);

  const item = await prisma.todoItem.findFirst({
    where: { id, list: listWhereVisibleToUser(auth.session!.householdId, auth.session!.userId) },
    include: {
      list: {
        select: { visibility: true, ownerUserId: true, householdId: true, household: { select: { timeZone: true } } },
      },
    },
  });
  if (!item) return jsonError("Not found", 404);

  let status: TodoStatus | undefined = parsed.data.status;
  if (status === undefined && parsed.data.done !== undefined) {
    status = parsed.data.done ? "DONE" : "TODO";
  }

  if (parsed.data.assigneeId) {
    const assignee = await prisma.user.findFirst({
      where: { id: parsed.data.assigneeId, householdId: item.list.householdId },
    });
    if (!assignee) return jsonError("Invalid assignee", 400);
  }

  const rule = parseRecurringRule(item.recurring);
  const completedAt = new Date();
  const wasComplete = isItemComplete(item.status);
  const willComplete = status !== undefined && isItemComplete(status);

  const updated = await prisma.$transaction(async (tx) => {
    let nextDue = undefined as Date | null | undefined;
    if (willComplete && !wasComplete && rule) {
      nextDue = dueAfterCompletion(completedAt, rule, item.list.household?.timeZone || DEFAULT_TIME_ZONE);
    } else if (parsed.data.dueAt !== undefined) {
      nextDue = parsed.data.dueAt ? new Date(parsed.data.dueAt) : null;
    }

    let doneAt: Date | null | undefined;
    let streak: { increment: number } | { set: number } | undefined;
    if (status !== undefined) {
      if (willComplete && !wasComplete) {
        doneAt = completedAt;
        streak = { increment: 1 };
      } else if (!willComplete && wasComplete) {
        doneAt = null;
        streak = { set: 0 };
      }
    }

    const row = await tx.todoItem.update({
      where: { id },
      data: {
        title: parsed.data.title,
        status,
        assigneeId: parsed.data.assigneeId,
        dueAt: nextDue,
        doneAt,
        streak,
        shoppingAisle: parsed.data.shoppingAisle,
      },
    });
    if (willComplete && !wasComplete) {
      await tx.todoCompletion.create({
        data: { itemId: id, userId: auth.session!.userId },
      });
    }
    return row;
  });

  return jsonOk({ item: updated });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const item = await prisma.todoItem.findFirst({
    where: { id, list: listWhereVisibleToUser(auth.session!.householdId, auth.session!.userId) },
  });
  if (!item) return jsonError("Not found", 404);
  await prisma.todoItem.delete({ where: { id } });
  return jsonOk({ ok: true });
}
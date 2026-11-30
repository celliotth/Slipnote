import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { dueAfterCompletion, parseRecurringRule } from "@/lib/todos/recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";

const patchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  done: z.boolean().optional(),
  dueAt: z.string().datetime().nullable().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid update", 400);

  const item = await prisma.todoItem.findFirst({
    where: { id, list: listWhereVisibleToUser(auth.session!.householdId, auth.session!.userId) },
    include: { list: { select: { visibility: true, ownerUserId: true } } },
  });
  if (!item) return jsonError("Not found", 404);

  const done = parsed.data.done;
  const rule = parseRecurringRule(item.recurring);
  const completedAt = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    let nextDue = undefined as Date | null | undefined;
    if (done === true && rule) {
      nextDue = dueAfterCompletion(completedAt, rule);
    } else if (parsed.data.dueAt !== undefined) {
      nextDue = parsed.data.dueAt ? new Date(parsed.data.dueAt) : null;
    }
    const row = await tx.todoItem.update({
      where: { id },
      data: {
        title: parsed.data.title,
        dueAt: nextDue,
        done,
        doneAt: done === true ? completedAt : done === false ? null : undefined,
        streak:
          done === true ? { increment: 1 } : done === false ? { set: 0 } : undefined,
      },
    });
    if (done === true) {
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
    include: { list: { select: { visibility: true, ownerUserId: true } } },
  });
  if (!item) return jsonError("Not found", 404);
  await prisma.todoItem.delete({ where: { id } });
  return jsonOk({ ok: true });
}
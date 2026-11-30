import { z } from "zod";
import { enqueueReceipt } from "@/lib/print/service";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import type { ReceiptBuildResult } from "@slipnote/print-engine";
import { canReadNote, listWhereVisibleToUser } from "@/lib/visibility";
import { prisma } from "@/lib/db";

const schema = z.object({
  label: z.string().min(1).max(120),
  printerId: z.string().optional(),
  sourceNoteId: z.string().optional(),
  sourceItemId: z.string().optional(),
  sourceListId: z.string().optional(),
  receipt: z.object({
    document: z.object({
      blocks: z.array(z.unknown()),
      columns: z.number(),
      title: z.string(),
    }),
    displayLines: z.array(z.string()),
    columns: z.number(),
    title: z.string(),
  }),
});

/** Authenticated only — no public print endpoint. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid print job", 400);

  const householdId = auth.session!.householdId;
  const userId = auth.session!.userId;

  if (parsed.data.sourceNoteId) {
    const note = await prisma.note.findFirst({
      where: { id: parsed.data.sourceNoteId, householdId },
    });
    if (!note || !canReadNote(note, userId)) {
      return jsonError("Cannot print this note", 403);
    }
  }

  if (parsed.data.sourceItemId) {
    const item = await prisma.todoItem.findFirst({
      where: {
        id: parsed.data.sourceItemId,
        list: listWhereVisibleToUser(householdId, userId),
      },
    });
    if (!item) return jsonError("Cannot print this item", 403);
  }

  if (parsed.data.sourceListId) {
    const list = await prisma.todoList.findFirst({
      where: {
        id: parsed.data.sourceListId,
        ...listWhereVisibleToUser(householdId, userId),
      },
    });
    if (!list) return jsonError("Cannot print this list", 403);
  }

  const jobId = await enqueueReceipt(
    householdId,
    parsed.data.printerId ?? null,
    parsed.data.label,
    parsed.data.receipt as ReceiptBuildResult,
  );
  return jsonOk({ jobId });
}
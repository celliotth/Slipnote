import { z } from "zod";
import { DateTime } from "luxon";
import {
  formatActionItemsReceipt,
  formatNoteReceipt,
  formatTodoItemReceipt,
  formatSurpriseRevealReceipt,
  formatTestReceipt,
  receiptToPreviewItems,
  type SurpriseTemplateId,
} from "@slipnote/print-engine";
import { surpriseRevealUrl } from "@/lib/surprise/service";
import { buildShoppingReceipt } from "@/lib/shopping/receipt";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { defaultColumnsForWidth } from "@slipnote/config";
import { logoBase64ToBitonal } from "@/lib/image/bitonal";
import { canReadNote, listWhereVisibleToUser } from "@/lib/visibility";
import { itemDoneForPrint } from "@/lib/todos/status";
import { buildTodaySlipForUser, resolvePrintColumns } from "@/lib/calendar/today-bundle";

const schema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("test"),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("item"),
    itemId: z.string(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("list"),
    listId: z.string(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("today"),
    /** Another day from the home page calendar ("yyyy-MM-dd"); today when left out. */
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((d) => DateTime.fromISO(d).isValid)
      .optional(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("shopping"),
    listId: z.string().optional(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("surprise"),
    teaser: z.string().max(120).default("Scan me ❤️"),
    template: z.enum(["love", "gift", "sparkle", "birthday"]).default("love"),
    surpriseToken: z.string().optional(),
    recipientId: z.string().optional(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("action-items"),
    title: z.string(),
    summary: z.string(),
    items: z.array(
      z.object({
        title: z.string(),
        dueAt: z.string().datetime().nullable().optional(),
      }),
    ),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("note-reprint"),
    noteId: z.string(),
    printerId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("note"),
    template: z.enum(["love", "reminder", "shopping"]),
    title: z.string().optional(),
    body: z.string(),
    qrPayload: z.string().optional(),
    logoBase64: z.string().max(1_500_000).optional(),
    printerId: z.string().optional(),
  }),
]);

async function resolveColumns(householdId: string, printerId?: string) {
  if (printerId) {
    const p = await prisma.printer.findFirst({ where: { id: printerId, householdId } });
    if (p) return p.columns;
  }
  const p = await prisma.printer.findFirst({
    where: { householdId, enabled: true },
    orderBy: { createdAt: "asc" },
  });
  return p?.columns ?? defaultColumnsForWidth(80);
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid preview request", 400);

  const householdId = auth.session!.householdId;
  const columns = await resolveColumns(householdId, parsed.data.printerId);

  let receipt;
  if (parsed.data.kind === "test") {
    receipt = formatTestReceipt(columns);
  } else if (parsed.data.kind === "note-reprint") {
    const note = await prisma.note.findFirst({
      where: { id: parsed.data.noteId, householdId },
    });
    if (!note || !canReadNote(note, auth.session!.userId)) {
      return jsonError("Note not found", 404);
    }
    receipt = await formatNoteReceipt({
      template: note.template as "love" | "reminder" | "shopping",
      title: note.title,
      body: note.body,
      columns,
    });
  } else if (parsed.data.kind === "note") {
    const logoImage = parsed.data.logoBase64
      ? await logoBase64ToBitonal(parsed.data.logoBase64, Math.min(columns * 8, 384))
      : null;
    receipt = await formatNoteReceipt({
      template: parsed.data.template,
      title: parsed.data.title,
      body: parsed.data.body,
      columns,
      qrPayload: parsed.data.qrPayload,
      logoImage,
    });
  } else if (parsed.data.kind === "action-items") {
    receipt = formatActionItemsReceipt({
      title: parsed.data.title,
      summary: parsed.data.summary,
      columns,
      items: parsed.data.items.map((i) => ({
        title: i.title,
        dueAt: i.dueAt ? new Date(i.dueAt) : null,
      })),
    });
  } else if (parsed.data.kind === "item") {
    const item = await prisma.todoItem.findFirst({
      where: {
        id: parsed.data.itemId,
        list: listWhereVisibleToUser(householdId, auth.session!.userId),
      },
    });
    if (!item) return jsonError("Item not found", 404);
    receipt = formatTodoItemReceipt({
      subtitle: "Task",
      columns,
      items: [
        { title: item.title, done: itemDoneForPrint(item.status), dueAt: item.dueAt },
      ],
    });
  } else if (parsed.data.kind === "list") {
    const list = await prisma.todoList.findFirst({
      where: {
        id: parsed.data.listId,
        ...listWhereVisibleToUser(householdId, auth.session!.userId),
      },
      include: { items: true },
    });
    if (!list) return jsonError("List not found", 404);
    if (list.kind === "SHOPPING") {
      receipt = buildShoppingReceipt(columns, list.items, list.title);
    } else {
      receipt = formatTodoItemReceipt({
        subtitle: list.title,
        columns,
        items: list.items.map((i) => ({
          title: i.title,
          done: itemDoneForPrint(i.status),
          dueAt: i.dueAt,
        })),
      });
    }
  } else if (parsed.data.kind === "surprise") {
    const token = parsed.data.surpriseToken ?? "sur_preview_token";
    const url = token.startsWith("sur_") ? surpriseRevealUrl(token) : token;
    const [sender, recipient] = await Promise.all([
      prisma.user.findUnique({ where: { id: auth.session!.userId }, select: { name: true } }),
      parsed.data.recipientId
        ? prisma.user.findFirst({
            where: { id: parsed.data.recipientId, householdId: auth.session!.householdId },
            select: { name: true },
          })
        : null,
    ]);
    receipt = await formatSurpriseRevealReceipt({
      template: parsed.data.template as SurpriseTemplateId,
      toName: recipient?.name,
      fromName: sender?.name,
      teaser: parsed.data.teaser,
      qrUrl: url,
      columns,
    });
  } else if (parsed.data.kind === "shopping") {
    const list =
      parsed.data.listId != null
        ? await prisma.todoList.findFirst({
            where: {
              id: parsed.data.listId,
              kind: "SHOPPING",
              ...listWhereVisibleToUser(householdId, auth.session!.userId),
            },
            include: { items: true },
          })
        : await prisma.todoList.findFirst({
            where: {
              householdId,
              kind: "SHOPPING",
              ...listWhereVisibleToUser(householdId, auth.session!.userId),
            },
            include: { items: true },
            orderBy: { createdAt: "asc" },
          });
    if (!list) return jsonError("Shopping list not found", 404);
    receipt = buildShoppingReceipt(columns, list.items, list.title);
  } else {
    receipt = await buildTodaySlipForUser(
      householdId,
      auth.session!.userId,
      await resolvePrintColumns(householdId, parsed.data.printerId),
      new Date(),
      parsed.data.date,
    );
  }

  return jsonOk({
    columns,
    previewItems: receiptToPreviewItems(receipt),
    receipt,
  });
}
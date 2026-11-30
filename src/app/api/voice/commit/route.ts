import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

const itemSchema = z.object({
  title: z.string().min(1).max(200),
  dueAt: z.string().datetime().nullable().optional(),
  selected: z.boolean(),
});

const schema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().max(500),
  body: z.string().min(1).max(4000),
  listTitle: z.string().min(1).max(120),
  items: z.array(itemSchema),
  printAfterSave: z.boolean().optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid save payload", 400);

  const householdId = auth.session!.householdId;
  const data = parsed.data;

  const result = await prisma.$transaction(async (tx) => {
    let list = await tx.todoList.findFirst({
      where: { householdId, title: data.listTitle },
    });
    if (!list) {
      list = await tx.todoList.create({
        data: { householdId, title: data.listTitle },
      });
    }

    const note = await tx.note.create({
      data: {
        householdId,
        authorId: auth.session!.userId,
        template: "reminder",
        title: data.title,
        body: `${data.summary}\n\n${data.body}`,
      },
    });

    const createdItems = [];
    for (const item of data.items.filter((i) => i.selected)) {
      const row = await tx.todoItem.create({
        data: {
          listId: list.id,
          title: item.title,
          dueAt: item.dueAt ? new Date(item.dueAt) : null,
        },
      });
      createdItems.push(row);
    }

    return { note, list, items: createdItems };
  });

  return jsonOk({
    noteId: result.note.id,
    listId: result.list.id,
    itemIds: result.items.map((i) => i.id),
    printAfterSave: data.printAfterSave ?? false,
  });
}
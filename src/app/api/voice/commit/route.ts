import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { guessShoppingAisle } from "@/lib/shopping/aisle";
import { getOrCreateShoppingList } from "@/lib/shopping/list";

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
  visibility: z.enum(["shared", "private"]).optional(),
  listVisibility: z.enum(["shared", "private"]).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid save payload", 400);

  const householdId = auth.session!.householdId;
  const data = parsed.data;

  const user = await prisma.user.findUnique({
    where: { id: auth.session!.userId },
    select: { defaultNoteVisibility: true },
  });
  const noteVisibility =
    data.visibility === "private"
      ? "PRIVATE"
      : data.visibility === "shared"
        ? "SHARED"
        : user?.defaultNoteVisibility ?? "SHARED";
  const listVisibility = data.listVisibility === "private" ? "PRIVATE" : "SHARED";

  const result = await prisma.$transaction(async (tx) => {
    const wantsShopping = /shopping/i.test(data.listTitle);
    let list = wantsShopping
      ? await tx.todoList.findFirst({ where: { householdId, kind: "SHOPPING" } })
      : await tx.todoList.findFirst({
          where: { householdId, title: data.listTitle, kind: "STANDARD" },
        });
    if (!list) {
      if (wantsShopping) {
        list = await getOrCreateShoppingList(tx, householdId);
      } else {
        list = await tx.todoList.create({
          data: {
            householdId,
            title: data.listTitle,
            kind: "STANDARD",
            visibility: listVisibility,
            ownerUserId:
              listVisibility === "PRIVATE" ? auth.session!.userId : null,
          },
        });
      }
    }

    const note = await tx.note.create({
      data: {
        householdId,
        authorId: auth.session!.userId,
        template: "reminder",
        title: data.title,
        body: `${data.summary}\n\n${data.body}`,
        visibility: noteVisibility,
      },
    });

    const createdItems = [];
    for (const item of data.items.filter((i) => i.selected)) {
      const row = await tx.todoItem.create({
        data: {
          listId: list.id,
          title: item.title,
          dueAt: item.dueAt ? new Date(item.dueAt) : null,
          shoppingAisle:
            list.kind === "SHOPPING" ? guessShoppingAisle(item.title) : null,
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
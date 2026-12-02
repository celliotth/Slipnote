import { z } from "zod";
import { formatTodoItemReceipt } from "@slipnote/print-engine";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { tidyText, tidyTitle } from "@/lib/text/clean";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { guessShoppingAisle } from "@/lib/shopping/aisle";
import { getOrCreateShoppingList } from "@/lib/shopping/list";
import { pushToUser } from "@/lib/push/send";
import { logEvent } from "@/lib/log";

const itemSchema = z.object({
  title: z.string().min(1).max(200),
  dueAt: z.string().datetime().nullable().optional(),
  selected: z.boolean(),
  /** Who the to-do is for. Left out means the person saving. */
  assigneeId: z.string().nullable().optional(),
});

const schema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().max(500),
  body: z.string().min(1).max(4000),
  listTitle: z.string().min(1).max(120),
  items: z.array(itemSchema),
  printAfterSave: z.boolean().optional(),
  /** Keep the note itself (default). Turn off to save only the to-dos. */
  keepNote: z.boolean().optional(),
  /** Tell the people who were given to-dos (default). */
  notify: z.boolean().optional(),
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

  const meId = auth.session!.userId;
  const selected = data.items.filter((i) => i.selected);

  // Every assignee must be someone in this household.
  const members = await prisma.user.findMany({ where: { householdId }, select: { id: true, name: true } });
  const memberIds = new Set(members.map((m) => m.id));
  for (const item of selected) {
    if (item.assigneeId && !memberIds.has(item.assigneeId)) return jsonError("That person isn't in your household", 400);
  }
  const forOthers = selected.some((i) => i.assigneeId && i.assigneeId !== meId);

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

    // To-dos for other people must live on a shared list, or they could never see them.
    let sharedList = list;
    if (forOthers && list.visibility === "PRIVATE") {
      sharedList =
        (await tx.todoList.findFirst({ where: { householdId, title: data.listTitle, kind: "STANDARD", visibility: "SHARED" } })) ??
        (await tx.todoList.create({
          data: { householdId, title: data.listTitle, kind: "STANDARD", visibility: "SHARED", ownerUserId: null },
        }));
    }

    const note =
      data.keepNote === false
        ? null
        : await tx.note.create({
            data: {
              householdId,
              authorId: meId,
              template: "reminder",
              title: tidyTitle(data.title),
              body: `${tidyText(data.summary)}\n\n${tidyText(data.body)}`,
              visibility: noteVisibility,
            },
          });

    const createdItems = [];
    for (const item of selected) {
      const assigneeId = item.assigneeId ?? meId;
      const target = assigneeId !== meId ? sharedList : list;
      const row = await tx.todoItem.create({
        data: {
          listId: target.id,
          title: tidyTitle(item.title),
          dueAt: item.dueAt ? new Date(item.dueAt) : null,
          assigneeId,
          shoppingAisle:
            target.kind === "SHOPPING" ? guessShoppingAisle(item.title) : null,
        },
      });
      createdItems.push(row);
    }

    return { note, list, items: createdItems };
  });

  // Tell each person who was given something (not the person who wrote it).
  const notified: string[] = [];
  if (data.notify !== false) {
    const me = members.find((m) => m.id === meId);
    const byPerson = new Map<string, string[]>();
    for (const row of result.items) {
      if (row.assigneeId && row.assigneeId !== meId) {
        byPerson.set(row.assigneeId, [...(byPerson.get(row.assigneeId) ?? []), row.title]);
      }
    }
    for (const [personId, titles] of byPerson) {
      const who = members.find((m) => m.id === personId);
      const shown = titles.slice(0, 3).join(", ") + (titles.length > 3 ? ` and ${titles.length - 3} more` : "");
      const sent = await pushToUser(personId, {
        title: `${me?.name ?? "Someone"} added to your to-do list`,
        body: shown,
        url: "/",
      }).catch(() => 0);
      logEvent(
        sent > 0 ? "info" : "warn",
        "push",
        `${me?.name ?? "Someone"} gave ${who?.name ?? "someone"} ${titles.length} to-do${titles.length === 1 ? "" : "s"}`,
        sent > 0 ? "notification sent" : "no notification sent (they have not turned on notifications on a device)",
      );
      if (who) notified.push(who.name);
      if (sent === 0 && who) {
        // They have no device that can be notified, so put it on paper instead.
        try {
          const columns = await resolvePrintColumns(householdId);
          const receipt = formatTodoItemReceipt({
            subtitle: `For ${who.name} · from ${me?.name ?? "someone"}`,
            items: titles.map((t) => ({ title: t, done: false })),
            columns,
          });
          await enqueueReceipt(householdId, null, `To-do for ${who.name}`, receipt, { ephemeral: true });
          logEvent("info", "print", `Printed a to-do slip for ${who.name}`, "they have no notification device");
        } catch (e) {
          logEvent("warn", "print", `Could not queue a to-do slip for ${who.name}`, e instanceof Error ? e.message : String(e));
        }
      }
    }
  }

  return jsonOk({
    noteId: result.note?.id ?? null,
    notified,
    listId: result.list.id,
    itemIds: result.items.map((i) => i.id),
    printAfterSave: data.printAfterSave ?? false,
  });
}
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { applyRecurringResets } from "@/lib/todos/apply-recurrence";
import { listWhereVisibleToUser } from "@/lib/visibility";
import { isItemComplete } from "@/lib/todos/status";
import { guessShoppingAisle, sortShoppingAisles } from "@/lib/shopping/aisle";
import { getOrCreateShoppingList } from "@/lib/shopping/list";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  await applyRecurringResets(auth.session!.householdId);

  const list = await getOrCreateShoppingList(prisma, auth.session!.householdId);
  if (list.visibility === "PRIVATE" && list.ownerUserId !== auth.session!.userId) {
    return jsonError("Not found", 404);
  }

  const items = await prisma.todoItem.findMany({
    where: { listId: list.id },
    orderBy: [{ status: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });

  const openItems = items.filter((i) => !isItemComplete(i.status));
  const aisleBuckets = new Map<
    string,
    { id: string; title: string; shoppingAisle: string; status: string }[]
  >();
  for (const item of openItems) {
    const aisle = item.shoppingAisle?.trim() || guessShoppingAisle(item.title);
    const row = {
      id: item.id,
      title: item.title,
      shoppingAisle: aisle,
      status: item.status,
    };
    const bucket = aisleBuckets.get(aisle) ?? [];
    bucket.push(row);
    aisleBuckets.set(aisle, bucket);
  }
  const aisles = sortShoppingAisles([...aisleBuckets.keys()]);

  return jsonOk({
    list: { id: list.id, title: list.title, kind: list.kind },
    counts: {
      open: openItems.length,
      done: items.length - openItems.length,
    },
    aisles: aisles.map((aisle) => ({
      aisle,
      items: aisleBuckets.get(aisle) ?? [],
    })),
    items: items.map((i) => ({
      id: i.id,
      title: i.title,
      status: i.status,
      done: isItemComplete(i.status),
      shoppingAisle: i.shoppingAisle,
    })),
  });
}

const addSchema = z.object({
  title: z.string().min(1).max(200),
  shoppingAisle: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = addSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid item", 400);

  const list = await getOrCreateShoppingList(prisma, auth.session!.householdId);
  const aisle = parsed.data.shoppingAisle?.trim() || guessShoppingAisle(parsed.data.title);

  const item = await prisma.todoItem.create({
    data: {
      listId: list.id,
      title: parsed.data.title.trim(),
      shoppingAisle: aisle,
    },
  });
  return jsonOk({ item: { id: item.id, title: item.title, shoppingAisle: aisle } });
}
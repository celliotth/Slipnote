import { formatShoppingListReceipt } from "@slipnote/print-engine";
import { groupShoppingByAisle, sortShoppingAisles, type ShoppingListItem } from "./aisle";
import { isItemComplete } from "@/lib/todos/status";
import type { TodoStatus } from "@prisma/client";

export function buildShoppingReceipt(
  columns: number,
  items: { title: string; status: TodoStatus; shoppingAisle?: string | null }[],
  subtitle = "Shopping list",
) {
  const open: ShoppingListItem[] = items
    .filter((i) => !isItemComplete(i.status))
    .map((i) => ({
      title: i.title,
      done: false,
      shoppingAisle: i.shoppingAisle,
    }));
  const grouped = groupShoppingByAisle(open);
  const aisles = sortShoppingAisles([...grouped.keys()]);
  const groups = aisles.map((aisle) => ({
    aisle,
    items: (grouped.get(aisle) ?? []).map((i) => ({ title: i.title, done: i.done })),
  }));
  return formatShoppingListReceipt({
    columns,
    subtitle,
    groups,
  });
}
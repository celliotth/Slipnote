/** Store-style aisle labels in walk order. */
export const SHOPPING_AISLE_ORDER = [
  "Produce",
  "Meat & seafood",
  "Dairy & eggs",
  "Bakery",
  "Frozen",
  "Pantry",
  "Beverages",
  "Household",
  "Personal care",
  "Other",
] as const;

export type ShoppingAisle = (typeof SHOPPING_AISLE_ORDER)[number];

const KEYWORD_AISLES: { aisle: ShoppingAisle; words: RegExp }[] = [
  { aisle: "Produce", words: /\b(apples?|bananas?|lettuce|tomato|onion|potato|carrot|fruit|veg|salad|berries|grape|lemon|lime|pepper|celery|broccoli|cilantro|herb|mushroom)\b/i },
  { aisle: "Meat & seafood", words: /\b(chicken|beef|pork|steak|bacon|sausage|fish|salmon|shrimp|meat|turkey|ham)\b/i },
  { aisle: "Dairy & eggs", words: /\b(milk|cheese|yogurt|butter|cream|egg|eggs|sour cream|cottage)\b/i },
  { aisle: "Bakery", words: /\b(bread|bagel|bun|roll|tortilla|croissant|muffin|cake)\b/i },
  { aisle: "Frozen", words: /\b(frozen|ice cream|pizza)\b/i },
  { aisle: "Pantry", words: /\b(rice|pasta|beans|cereal|flour|sugar|salt|oil|vinegar|sauce|soup|can|spice|nut|peanut butter|jam|honey|oat)\b/i },
  { aisle: "Beverages", words: /\b(coffee|tea|soda|juice|water|drink|beer|wine|seltzer)\b/i },
  { aisle: "Household", words: /\b(paper towel|toilet paper|trash bag|detergent|soap|cleaner|battery|light bulb|foil|ziploc)\b/i },
  { aisle: "Personal care", words: /\b(shampoo|toothpaste|deodorant|lotion|razor|tissue)\b/i },
];

export function guessShoppingAisle(title: string): ShoppingAisle {
  const t = title.trim();
  for (const { aisle, words } of KEYWORD_AISLES) {
    if (words.test(t)) return aisle;
  }
  return "Other";
}

export function sortShoppingAisles(aisles: string[]): string[] {
  const rank = new Map(SHOPPING_AISLE_ORDER.map((a, i) => [a, i]));
  return [...new Set(aisles)].sort((a, b) => {
    const ra = rank.get(a as ShoppingAisle) ?? 999;
    const rb = rank.get(b as ShoppingAisle) ?? 999;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
}

export interface ShoppingListItem {
  title: string;
  done: boolean;
  shoppingAisle?: string | null;
}

export function groupShoppingByAisle(items: ShoppingListItem[]): Map<string, ShoppingListItem[]> {
  const map = new Map<string, ShoppingListItem[]>();
  for (const item of items) {
    const aisle = item.shoppingAisle?.trim() || guessShoppingAisle(item.title);
    const bucket = map.get(aisle) ?? [];
    bucket.push({ ...item, shoppingAisle: aisle });
    map.set(aisle, bucket);
  }
  return map;
}

/** Split spoken shopping utterances into item titles. */
export function parseShoppingUtterance(transcript: string): string[] {
  const cleaned = transcript
    .replace(/^(?:add|get|buy|pick up|we need|i need)\s+/i, "")
    .trim();
  const parts = cleaned
    .split(/\s*,\s*|\s+and\s+|\n+/)
    .map((s) => s.replace(/^[-*•\d.)]+\s*/, "").trim())
    .filter((s) => s.length > 1 && s.length <= 200);
  return [...new Set(parts)];
}
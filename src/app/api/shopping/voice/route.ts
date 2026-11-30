import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { isVoiceRateLimited, recordVoiceRequest } from "@/lib/auth/voice-rate-limit";
import { guessShoppingAisle, parseShoppingUtterance } from "@/lib/shopping/aisle";
import { getOrCreateShoppingList } from "@/lib/shopping/list";

const schema = z.object({
  transcript: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  if (await isVoiceRateLimited(auth.session!.userId, "shopping")) {
    return jsonError("Rate limited — try again shortly", 429);
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid transcript", 400);

  const titles = parseShoppingUtterance(parsed.data.transcript);
  if (titles.length === 0) return jsonError("No items heard", 400);

  const list = await getOrCreateShoppingList(prisma, auth.session!.householdId);
  const created = [];
  for (const title of titles) {
    const item = await prisma.todoItem.create({
      data: {
        listId: list.id,
        title,
        shoppingAisle: guessShoppingAisle(title),
      },
    });
    created.push(item);
  }

  await recordVoiceRequest(auth.session!.userId, "shopping");
  return jsonOk({
    listId: list.id,
    items: created.map((i) => ({
      id: i.id,
      title: i.title,
      shoppingAisle: i.shoppingAisle,
    })),
  });
}
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { resolveIntegrationAuth, scopeAllowed } from "@/lib/integrations/auth";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";

const schema = z.object({
  title: z.string().min(1).max(200),
  listTitle: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  const auth = await resolveIntegrationAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);
  if (!scopeAllowed(auth.scopes, "add_todo")) return jsonError("Forbidden", 403);
  if (inboundRateLimited(`api:${auth.tokenId}`, 60)) return jsonError("Rate limited", 429);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid body", 400);

  const listTitle = parsed.data.listTitle ?? "Inbox";
  let list = await prisma.todoList.findFirst({
    where: { householdId: auth.householdId, title: listTitle, kind: "STANDARD" },
  });
  if (!list) {
    list = await prisma.todoList.create({
      data: { householdId: auth.householdId, title: listTitle },
    });
  }
  const item = await prisma.todoItem.create({
    data: { listId: list.id, title: parsed.data.title },
  });
  return jsonOk({ itemId: item.id, listId: list.id });
}
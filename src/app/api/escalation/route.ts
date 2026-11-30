import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const rules = await prisma.todoEscalationRule.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "desc" },
  });
  return jsonOk({ rules });
}

const createSchema = z.object({
  todoItemId: z.string().optional(),
  listId: z.string().optional(),
  localTime: z.string().regex(/^\d{2}:\d{2}$/).default("18:00"),
  doPrint: z.boolean().default(true),
  doPush: z.boolean().default(true),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid rule", 400);
  if (!parsed.data.todoItemId && !parsed.data.listId) {
    return jsonError("Specify todoItemId or listId", 400);
  }
  const rule = await prisma.todoEscalationRule.create({
    data: {
      householdId: auth.session!.householdId,
      todoItemId: parsed.data.todoItemId,
      listId: parsed.data.listId,
      localTime: parsed.data.localTime,
      doPrint: parsed.data.doPrint,
      doPush: parsed.data.doPush,
    },
  });
  return jsonOk({ rule });
}
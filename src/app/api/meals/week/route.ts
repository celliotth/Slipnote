import { z } from "zod";
import { formatMealWeekReceipt } from "@slipnote/print-engine";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { dinnersRecord, MEAL_DAY_FIELDS, shoppingTitlesFromMeals } from "@/lib/meals/week";

function mondayOfWeek(d = new Date()): string {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const url = new URL(req.url);
  const weekStart = url.searchParams.get("weekStart") ?? mondayOfWeek();
  const week = await prisma.mealPlanWeek.findUnique({
    where: { householdId_weekStart: { householdId: auth.session!.householdId, weekStart } },
  });
  return jsonOk({ week, weekStart });
}

const patchSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dinnerMon: z.string().max(200).optional(),
  dinnerTue: z.string().max(200).optional(),
  dinnerWed: z.string().max(200).optional(),
  dinnerThu: z.string().max(200).optional(),
  dinnerFri: z.string().max(200).optional(),
  dinnerSat: z.string().max(200).optional(),
  dinnerSun: z.string().max(200).optional(),
  print: z.boolean().optional(),
  addToShopping: z.boolean().optional(),
});

export async function PUT(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid meal plan", 400);

  const data: Record<string, string> = {};
  for (const field of MEAL_DAY_FIELDS) {
    if (parsed.data[field] !== undefined) data[field] = parsed.data[field]!;
  }

  const week = await prisma.mealPlanWeek.upsert({
    where: {
      householdId_weekStart: {
        householdId: auth.session!.householdId,
        weekStart: parsed.data.weekStart,
      },
    },
    create: {
      householdId: auth.session!.householdId,
      weekStart: parsed.data.weekStart,
      ...data,
    },
    update: data,
  });

  if (parsed.data.addToShopping) {
    const list = await prisma.todoList.findFirst({
      where: { householdId: auth.session!.householdId, kind: "SHOPPING" },
    });
    if (list) {
      for (const title of shoppingTitlesFromMeals(week)) {
        await prisma.todoItem.create({
          data: { listId: list.id, title, shoppingAisle: "Other" },
        });
      }
    }
  }

  if (parsed.data.print) {
    const columns = await resolvePrintColumns(auth.session!.householdId);
    const receipt = formatMealWeekReceipt({
      weekStart: week.weekStart,
      columns,
      dinners: dinnersRecord(week),
    });
    await enqueueReceipt(auth.session!.householdId, null, `Meal plan ${week.weekStart}`, receipt);
  }

  return jsonOk({ week });
}
import { DateTime } from "luxon";
import { prisma } from "@/lib/db";

const FIELDS = ["dinnerMon", "dinnerTue", "dinnerWed", "dinnerThu", "dinnerFri", "dinnerSat", "dinnerSun"] as const;

/** The Monday (ISO date) of the week that contains `now`, and which dinner field is today's. */
export function mealSlotFor(timeZone: string, now = new Date()) {
  const day = DateTime.fromJSDate(now, { zone: timeZone }).startOf("day");
  return { weekStart: day.minus({ days: day.weekday - 1 }).toISODate()!, field: FIELDS[day.weekday - 1]! };
}

/** Tonight's planned dinner from the meal planner, or null when nothing is planned. */
export async function tonightsDinner(householdId: string, timeZone: string, now = new Date()): Promise<string | null> {
  const { weekStart, field } = mealSlotFor(timeZone, now);
  const week = await prisma.mealPlanWeek.findUnique({ where: { householdId_weekStart: { householdId, weekStart } } });
  const dinner = week?.[field]?.trim();
  return dinner ? dinner : null;
}

/** Planned dinners for a set of household dates ("yyyy-MM-dd"), keyed by date. Unplanned days are left out. */
export async function dinnersByDate(householdId: string, dates: string[]): Promise<Map<string, string>> {
  const slots = dates.map((date) => {
    const day = DateTime.fromISO(date);
    return { date, weekStart: day.minus({ days: day.weekday - 1 }).toISODate()!, field: FIELDS[day.weekday - 1]! };
  });
  const weekStarts = [...new Set(slots.map((s) => s.weekStart))];
  if (!weekStarts.length) return new Map();
  const weeks = await prisma.mealPlanWeek.findMany({ where: { householdId, weekStart: { in: weekStarts } } });
  const byWeek = new Map(weeks.map((w) => [w.weekStart, w]));
  const out = new Map<string, string>();
  for (const s of slots) {
    const dinner = byWeek.get(s.weekStart)?.[s.field]?.trim();
    if (dinner) out.set(s.date, dinner);
  }
  return out;
}

import type { MealPlanWeek } from "@prisma/client";

export const MEAL_DAY_FIELDS = [
  "dinnerMon",
  "dinnerTue",
  "dinnerWed",
  "dinnerThu",
  "dinnerFri",
  "dinnerSat",
  "dinnerSun",
] as const;

export type MealDayField = (typeof MEAL_DAY_FIELDS)[number];

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function dinnersRecord(week: MealPlanWeek): Record<(typeof DAY_LABELS)[number], string> {
  return {
    Mon: week.dinnerMon,
    Tue: week.dinnerTue,
    Wed: week.dinnerWed,
    Thu: week.dinnerThu,
    Fri: week.dinnerFri,
    Sat: week.dinnerSat,
    Sun: week.dinnerSun,
  };
}

/** Split comma-separated ingredients from meal titles for shopping. */
export function shoppingTitlesFromMeals(week: MealPlanWeek): string[] {
  const titles = new Set<string>();
  for (const field of MEAL_DAY_FIELDS) {
    const raw = week[field].trim();
    if (!raw) continue;
  for (const part of raw.split(/[,;]+/)) {
      const t = part.trim();
      if (t.length > 1) titles.add(t);
    }
  }
  return [...titles];
}
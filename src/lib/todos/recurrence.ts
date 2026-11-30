import { addDays, addMonths, addWeeks, startOfDay } from "date-fns";
import type { TodoStatus } from "@prisma/client";
import { isItemComplete } from "./status";

export type RecurringRule = "daily" | "weekly" | "monthly";

const RULES: RecurringRule[] = ["daily", "weekly", "monthly"];

export function parseRecurringRule(value: string | null | undefined): RecurringRule | null {
  if (!value) return null;
  const v = value.toLowerCase().trim();
  return RULES.includes(v as RecurringRule) ? (v as RecurringRule) : null;
}

export function nextOccurrence(from: Date, rule: RecurringRule): Date {
  switch (rule) {
    case "daily":
      return addDays(startOfDay(from), 1);
    case "weekly":
      return addWeeks(startOfDay(from), 1);
    case "monthly":
      return addMonths(startOfDay(from), 1);
  }
}

export interface RecurringTodoRow {
  id: string;
  status: TodoStatus;
  dueAt: Date | null;
  recurring: string | null;
  doneAt: Date | null;
}

export interface RecurrencePatch {
  id: string;
  status?: TodoStatus;
  dueAt?: Date | null;
}

/**
 * When a recurring item was completed, dueAt holds the next period start.
 * When that time passes, mark it open again (To Do).
 */
export function computeRecurrenceResets(
  items: RecurringTodoRow[],
  now: Date = new Date(),
): RecurrencePatch[] {
  const patches: RecurrencePatch[] = [];
  for (const item of items) {
    const rule = parseRecurringRule(item.recurring);
    if (!rule || !isItemComplete(item.status) || !item.dueAt) continue;
    if (now >= item.dueAt) {
      patches.push({
        id: item.id,
        status: "TODO",
        dueAt: nextOccurrence(now, rule),
      });
    }
  }
  return patches;
}

export function dueAfterCompletion(completedAt: Date, rule: RecurringRule): Date {
  return nextOccurrence(completedAt, rule);
}
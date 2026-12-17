import { DateTime } from "luxon";
import type { TodoStatus } from "@prisma/client";
import { isItemComplete } from "./status";

export type RecurringRule = "daily" | "weekly" | "monthly";

const RULES: RecurringRule[] = ["daily", "weekly", "monthly"];

/** Used when a household has no time zone saved (same default as the Household table). */
export const DEFAULT_TIME_ZONE = "America/Chicago";

export function parseRecurringRule(value: string | null | undefined): RecurringRule | null {
  if (!value) return null;
  const v = value.toLowerCase().trim();
  return RULES.includes(v as RecurringRule) ? (v as RecurringRule) : null;
}

/**
 * The start of the next day / week / month after `from`, at local midnight in the household's
 * time zone. (The server runs in UTC inside Docker, so using the server's own midnight made a
 * daily task ticked off in the morning come back at 6 PM the same day in Central time.)
 */
export function nextOccurrence(from: Date, rule: RecurringRule, timeZone: string = DEFAULT_TIME_ZONE): Date {
  let start = DateTime.fromJSDate(from, { zone: timeZone });
  if (!start.isValid) start = DateTime.fromJSDate(from, { zone: DEFAULT_TIME_ZONE });
  start = start.startOf("day");
  switch (rule) {
    case "daily":
      return start.plus({ days: 1 }).toJSDate();
    case "weekly":
      return start.plus({ weeks: 1 }).toJSDate();
    case "monthly":
      return start.plus({ months: 1 }).toJSDate();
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
 * A done recurring item opens again (To Do) once its next period starts: its saved due date, but never
 * before the next local midnight / week / month after it was ticked off (household time zone), so rows
 * saved with the old UTC-midnight due date still wait for the real local midnight.
 */
export function computeRecurrenceResets(
  items: RecurringTodoRow[],
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIME_ZONE,
): RecurrencePatch[] {
  const patches: RecurrencePatch[] = [];
  for (const item of items) {
    const rule = parseRecurringRule(item.recurring);
    if (!rule || !isItemComplete(item.status)) continue;
    // The later of the saved due date (which a person may have pushed out) and the next local
    // period start after it was ticked off.
    const fromDone = item.doneAt ? nextOccurrence(item.doneAt, rule, timeZone) : null;
    const reopenAt = fromDone && item.dueAt ? (fromDone > item.dueAt ? fromDone : item.dueAt) : (fromDone ?? item.dueAt);
    if (!reopenAt) continue;
    if (now >= reopenAt) {
      patches.push({
        id: item.id,
        status: "TODO",
        dueAt: nextOccurrence(now, rule, timeZone),
      });
    }
  }
  return patches;
}

export function dueAfterCompletion(
  completedAt: Date,
  rule: RecurringRule,
  timeZone: string = DEFAULT_TIME_ZONE,
): Date {
  return nextOccurrence(completedAt, rule, timeZone);
}

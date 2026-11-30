import type { ScheduleRecurrence } from "@prisma/client";
import { householdLocalClock } from "../print/household-time";

export interface ScheduledNoteDueInput {
  recurrence: ScheduleRecurrence;
  scheduledAt: Date | null;
  yearlyMonth: number | null;
  yearlyDay: number | null;
  triggerTime: string;
  timeZone: string;
  now: Date;
}

/** Returns whether the schedule is due now and a dedupe fireKey if so. */
export function scheduledNoteDue(input: ScheduledNoteDueInput): { due: boolean; fireKey: string } {
  const { localDate, hhmm } = householdLocalClock(input.now, input.timeZone);
  const [y, m, d] = localDate.split("-").map((n) => Number(n));

  if (input.recurrence === "YEARLY") {
    const month = input.yearlyMonth ?? 0;
    const day = input.yearlyDay ?? 0;
    if (month !== m || day !== d) return { due: false, fireKey: "" };
    if (hhmm !== input.triggerTime) return { due: false, fireKey: "" };
    return { due: true, fireKey: `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
  }

  if (!input.scheduledAt) return { due: false, fireKey: "" };
  const target = input.scheduledAt.getTime();
  if (input.now.getTime() < target) return { due: false, fireKey: "" };
  const fireKey = input.scheduledAt.toISOString().slice(0, 16);
  return { due: true, fireKey };
}
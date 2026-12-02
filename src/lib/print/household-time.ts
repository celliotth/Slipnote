/** Local calendar date (YYYY-MM-DD) and HH:mm in an IANA time zone. */
export function householdLocalClock(now: Date, timeZone: string): { localDate: string; hhmm: string } {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(now).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const localDate = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const hhmm = `${hour.padStart(2, "0")}:${parts.minute}`;
  return { localDate, hhmm };
}

/** How long after the scheduled time a missed daily slip may still print. */
export const DAILY_PRINT_GRACE_MINUTES = 180;

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function shouldTriggerDailyPrint(input: {
  enabled: boolean;
  dailyPrintTime: string;
  timeZone: string;
  now: Date;
  lastPrintedLocalDate: string | null;
}): { trigger: boolean; localDate: string } {
  if (!input.enabled) return { trigger: false, localDate: "" };
  const { localDate, hhmm } = householdLocalClock(input.now, input.timeZone);
  if (input.lastPrintedLocalDate === localDate) {
    return { trigger: false, localDate };
  }
  // Print at the scheduled time, or shortly after if the app was busy, restarting or being updated
  // at that exact minute. Never before the scheduled time, and the caller prints at most once a day.
  const late = minutesOf(hhmm) - minutesOf(input.dailyPrintTime);
  const trigger = late >= 0 && late <= DAILY_PRINT_GRACE_MINUTES;
  return { trigger, localDate };
}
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
  const trigger = hhmm === input.dailyPrintTime;
  return { trigger, localDate };
}
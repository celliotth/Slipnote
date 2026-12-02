import ical from "node-ical";
import { DateTime } from "luxon";
import type { ParsedIcsEvent } from "./types";

export type { ParsedIcsEvent };

function isAllDayEvent(start: Date, end: Date): boolean {
  const durationMs = end.getTime() - start.getTime();
  if (durationMs >= 86_400_000 - 1000) {
    return (
      start.getUTCHours() === 0 &&
      start.getUTCMinutes() === 0 &&
      end.getUTCHours() === 0 &&
      end.getUTCMinutes() === 0
    );
  }
  return start.getHours() === 0 && start.getMinutes() === 0 && durationMs >= 86_399_000;
}

type IcalEvent = {
  start?: Date;
  end?: Date;
  uid?: string;
  summary?: string;
  location?: string;
  type?: string;
  datetype?: string;
  exdate?: Record<string, Date | undefined>;
  recurrences?: Record<string, Date>;
  rrule?: { between: (after: Date, before: Date, inc?: boolean) => Date[] };
};

function collectOccurrences(
  event: IcalEvent,
  windowStart: Date,
  windowEnd: Date,
): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const push = (start: Date, end: Date) => {
    if (end <= windowStart || start >= windowEnd) return;
    out.push({ start, end });
  };

  const baseStart = event.start as Date;
  const baseEnd = (event.end as Date | undefined) ?? new Date(baseStart.getTime() + 3_600_000);
  const duration = baseEnd.getTime() - baseStart.getTime();

  // Dates the calendar skipped ("this one doesn't repeat"). rrule does not apply these itself.
  const skipped = new Set<number>();
  for (const d of Object.values(event.exdate ?? {})) {
    if (d instanceof Date) skipped.add(d.getTime());
  }

  if (event.rrule) {
    const dates = event.rrule.between(windowStart, windowEnd, true) as Date[];
    for (const start of dates) {
      if (skipped.has(start.getTime())) continue;
      push(start, new Date(start.getTime() + duration));
    }
  } else {
    push(baseStart, baseEnd);
  }

  const recurrences = event.recurrences;
  if (recurrences) {
    for (const start of Object.values(recurrences)) {
      push(start, new Date(start.getTime() + duration));
    }
  }

  return out;
}

/**
 * Parse ICS text and return event instances overlapping [windowStart, windowEnd).
 * Handles recurring expansion (via node-ical), all-day VALUE=DATE, and TZID shifts.
 */
export function parseIcsEventsInWindow(
  icsText: string,
  windowStart: Date,
  windowEnd: Date,
  timeZone?: string,
): ParsedIcsEvent[] {
  const parsed = ical.sync.parseICS(icsText);
  const results: ParsedIcsEvent[] = [];

  for (const comp of Object.values(parsed)) {
    if (!comp || comp.type !== "VEVENT") continue;
    const uid = String(comp.uid ?? comp.summary ?? cryptoRandom());
    const title = String(comp.summary ?? "(Event)");
    const location = comp.location ? String(comp.location) : null;
    const occurrences = collectOccurrences(comp as IcalEvent, windowStart, windowEnd);
    for (const occ of occurrences) {
      const allDay = (comp as IcalEvent).datetype === "date" || isAllDayEvent(occ.start, occ.end);
      let startAt = occ.start;
      let endAt = occ.end;
      if (allDay && timeZone) {
        // An all-day event belongs to a calendar date, not to a moment in UTC.
        const at = (d: Date) =>
          DateTime.fromObject(
            { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() },
            { zone: timeZone },
          )
            .startOf("day")
            .toUTC()
            .toJSDate();
        startAt = at(occ.start);
        endAt = at(occ.end);
        if (endAt <= startAt) endAt = DateTime.fromJSDate(startAt).plus({ days: 1 }).toJSDate();
      }
      results.push({
        uid: `${uid}#${occ.start.toISOString()}`,
        baseUid: uid,
        title,
        location,
        startAt,
        endAt,
        allDay,
      });
    }
  }

  results.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  return results;
}

/** Test helper: interpret floating local DTSTART in a named zone on a calendar day. */
export function parseIcsFloatingStartInZone(
  dtStartLine: string,
  timeZone: string,
): Date {
  const m =
    /DTSTART(?:;TZID=([^:]+))?:(\d{8}T\d{6})/.exec(dtStartLine) ||
    /DTSTART;VALUE=DATE:(\d{8})/.exec(dtStartLine);
  if (!m) throw new Error("Unsupported DTSTART fixture");
  if (m[0].includes("VALUE=DATE")) {
    const raw = m[1]!;
    const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
    return DateTime.fromISO(iso, { zone: timeZone }).startOf("day").toUTC().toJSDate();
  }
  const tzid = m[1] ?? timeZone;
  const raw = m[2]!;
  const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(9, 11)}:${raw.slice(11, 13)}:${raw.slice(13, 15)}`;
  return DateTime.fromISO(iso, { zone: tzid }).toUTC().toJSDate();
}

function cryptoRandom(): string {
  return `evt_${Date.now()}`;
}
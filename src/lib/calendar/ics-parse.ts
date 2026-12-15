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

type IcalOverride = {
  start?: Date;
  end?: Date;
  recurrenceid?: Date;
  summary?: unknown;
  location?: unknown;
  status?: string;
};

type IcalEvent = {
  start?: Date;
  end?: Date;
  uid?: string;
  summary?: string;
  location?: string;
  type?: string;
  datetype?: string;
  exdate?: Record<string, Date | undefined>;
  /** One changed occurrence of a repeating event, keyed by the date it replaces. These are events, not dates. */
  recurrences?: Record<string, IcalOverride | undefined>;
  rrule?: { between: (after: Date, before: Date, inc?: boolean) => Date[] };
};

type Occurrence = { start: Date; end: Date; title?: string; location?: string | null };

const isDate = (d: unknown): d is Date => d instanceof Date && !Number.isNaN(d.getTime());

/** node-ical gives text either as a string or as { val, params }. */
function textOf(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "val" in v) return String((v as { val: unknown }).val);
  return undefined;
}

function collectOccurrences(event: IcalEvent, windowStart: Date, windowEnd: Date): Occurrence[] {
  const out: Occurrence[] = [];
  const push = (occ: Occurrence) => {
    if (occ.end <= windowStart || occ.start >= windowEnd) return;
    out.push(occ);
  };

  // An event with no usable start cannot be placed on a day; skip it instead of failing the whole calendar.
  if (!isDate(event.start)) return out;
  const baseStart = event.start;
  const baseEnd = isDate(event.end) && event.end > baseStart ? event.end : new Date(baseStart.getTime() + 3_600_000);
  const duration = baseEnd.getTime() - baseStart.getTime();

  // Dates the calendar skipped ("this one doesn't repeat"). rrule does not apply these itself.
  const skipped = new Set<number>();
  for (const d of Object.values(event.exdate ?? {})) {
    if (isDate(d)) skipped.add(d.getTime());
  }

  // Occurrences that were moved or renamed. node-ical lists each one under two keys, so dedupe by the date it replaces.
  const overrides = new Map<number, IcalOverride>();
  for (const ov of Object.values(event.recurrences ?? {})) {
    if (!ov) continue;
    const replaces = isDate(ov.recurrenceid) ? ov.recurrenceid : isDate(ov.start) ? ov.start : null;
    if (replaces) overrides.set(replaces.getTime(), ov);
  }

  if (event.rrule) {
    const dates = event.rrule.between(windowStart, windowEnd, true) as unknown[];
    for (const start of dates) {
      if (!isDate(start)) continue;
      if (skipped.has(start.getTime()) || overrides.has(start.getTime())) continue;
      push({ start, end: new Date(start.getTime() + duration) });
    }
  } else if (!overrides.has(baseStart.getTime())) {
    push({ start: baseStart, end: baseEnd });
  }

  for (const ov of overrides.values()) {
    if (String(ov.status ?? "").toUpperCase() === "CANCELLED") continue;
    if (!isDate(ov.start)) continue;
    const end = isDate(ov.end) && ov.end > ov.start ? ov.end : new Date(ov.start.getTime() + duration);
    const location = textOf(ov.location);
    push({ start: ov.start, end, title: textOf(ov.summary), location: location ?? undefined });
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
    const title = textOf(comp.summary) ?? "(Event)";
    const loc = textOf(comp.location);
    const location = loc ? loc : null;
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
        title: occ.title ?? title,
        location: occ.location ?? location,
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
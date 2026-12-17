import { DateTime } from "luxon";

/**
 * The same event often sits on several calendars (a family calendar and each parent's own, say).
 * Events with the same name, start and end are shown once: the first one wins, so its calendar's
 * colour is used. Placeholder names ("(Event)", "Busy") are never merged: those are different events
 * that just don't say what they are.
 */
type Ev = { title: string; startAt: Date | string; endAt: Date | string; allDay: boolean };

const PLACEHOLDER = /^(\(event\)|busy|\(no title\)|untitled)?$/;

const asDate = (d: Date | string) => (typeof d === "string" ? new Date(d) : d);

/** The match key, or null when the event must never be merged. */
export function eventKey(e: Ev, timeZone: string): string | null {
  const title = e.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  if (PLACEHOLDER.test(title)) return null;
  const start = asDate(e.startAt);
  const end = asDate(e.endAt);
  // All-day events: the same local days (feeds disagree on the clock time they store for "all day").
  const when = e.allDay
    ? `day:${DateTime.fromJSDate(start, { zone: timeZone }).toISODate()}..${DateTime.fromJSDate(end, { zone: timeZone }).toISODate()}`
    : `at:${start.toISOString()}..${end.toISOString()}`;
  return `${when}\n${title}`;
}

export function dedupeEvents<T extends Ev>(events: T[], timeZone: string): T[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const key = eventKey(e, timeZone);
    if (key === null) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

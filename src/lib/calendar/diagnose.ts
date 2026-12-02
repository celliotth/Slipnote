import { DateTime } from "luxon";
import { parseIcsEventsInWindow } from "./ics-parse";

export interface FeedReport {
  looksLikeCalendar: boolean;
  bytes: number;
  /** Event entries in the file, repeats counted once. */
  eventsInFile: number;
  /** Event instances from 30 days ago to 120 days ahead, repeats expanded. */
  eventsNearby: number;
  /** The next few events from now on. */
  upcoming: { title: string; when: string }[];
  problem: string | null;
  hint: string | null;
}

const GOOGLE_HINT =
  'In Google Calendar open Settings, choose the calendar, then "Integrate calendar" and copy the "Secret address in iCal format" (it ends in basic.ics). The "Public address" only works if the calendar is public.';

/** Look at a downloaded calendar file and say, in plain words, what is in it. Pure, so it can be tested. */
export function analyzeIcsFeed(text: string, timeZone: string, now = new Date()): FeedReport {
  const bytes = Buffer.byteLength(text);
  const base = { bytes, eventsInFile: 0, eventsNearby: 0, upcoming: [] as FeedReport["upcoming"] };
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    return {
      ...base,
      looksLikeCalendar: false,
      problem: "That link did not return a calendar. It looks like a web page.",
      hint: GOOGLE_HINT,
    };
  }
  const eventsInFile = (text.match(/^BEGIN:VEVENT/gim) ?? []).length;
  if (eventsInFile === 0) {
    return { ...base, looksLikeCalendar: true, problem: "The calendar is empty: it has no events in it.", hint: "Check you copied the link for the right calendar, and that it has events." };
  }
  const from = DateTime.fromJSDate(now, { zone: timeZone }).minus({ days: 30 }).toJSDate();
  const to = DateTime.fromJSDate(now, { zone: timeZone }).plus({ days: 120 }).toJSDate();
  let nearby: ReturnType<typeof parseIcsEventsInWindow> = [];
  try {
    nearby = parseIcsEventsInWindow(text, from, to, timeZone);
  } catch (e) {
    return {
      ...base,
      eventsInFile,
      looksLikeCalendar: true,
      problem: `The calendar has ${eventsInFile} events but Slipnote could not read them (${e instanceof Error ? e.message : "unknown error"}).`,
      hint: "Tell me the message above and I will fix the reader.",
    };
  }
  const upcoming = nearby
    .filter((e) => e.endAt > now)
    .slice(0, 5)
    .map((e) => ({
      title: e.title,
      when: e.allDay
        ? DateTime.fromJSDate(e.startAt, { zone: timeZone }).toFormat("ccc LLL d") + ", all day"
        : DateTime.fromJSDate(e.startAt, { zone: timeZone }).toFormat("ccc LLL d, h:mm a"),
    }));
  let problem: string | null = null;
  let hint: string | null = null;
  if (nearby.length === 0) {
    problem = `The calendar has ${eventsInFile} events, but none from the last 30 days to the next 4 months.`;
    hint = "Slipnote only keeps events from yesterday to three weeks ahead. Add an event for this week to see it appear.";
  } else if (upcoming.length === 0) {
    problem = "All the events found are already over.";
    hint = "Add an event for today or later to see it appear.";
  }
  return { looksLikeCalendar: true, bytes, eventsInFile, eventsNearby: nearby.length, upcoming, problem, hint };
}

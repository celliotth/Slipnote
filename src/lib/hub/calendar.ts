import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { formatEventTimeInZone } from "@/lib/calendar/local-day";
import { dedupeEvents } from "@/lib/calendar/dedupe";
import { calendarColor } from "./screen-care";
import type { SchoolMeal } from "./school-menu";

export interface HubEvent {
  id: string;
  title: string;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timeLabel: string;
  /** Compact start time for the month grid: "6p", "10:30a", or "" for all-day. */
  shortTime: string;
  calendar: string;
  color: string;
  /** True when someone picked this calendar's colour (the month grid then colours its text). */
  colorSet: boolean;
}

export interface HubDay {
  /** yyyy-MM-dd in the household's time zone. */
  date: string;
  label: string;
  dayOfMonth: number;
  isToday: boolean;
  isPast: boolean;
  events: HubEvent[];
  /** School meals: from MealViewer, or from a calendar marked "Lunch menu". */
  schoolMeals: SchoolMeal[];
  /** "early" for an early-release day, "closed" for no school, from event titles. */
  school: SchoolDay;
  /** Planned dinner from the meal planner (filled in by the data route), or null. */
  dinner: string | null;
}

export type SchoolDay = "early" | "closed" | null;

// Clear school phrases: safe to look for on any calendar.
const NO_SCHOOL_STRICT =
  /\b(no school|no classes|schools? (is |are )?closed|student holiday|teacher (work|planning|in-?service) day|professional (development|learning) day)\b/i;
const EARLY_STRICT = /\b(early (release|dismissal)|early-release)\b/i;
// Looser phrases ("Winter Break", "Half Day") that adults' calendars use too: only on school calendars.
const NO_SCHOOL_LOOSE = /\b((winter|spring|fall|thanksgiving|christmas|holiday) break|holiday)\b/i;
const EARLY_LOOSE = /\b(half[- ]day|minimum day|early out)\b/i;

/**
 * Whether a day says school lets out early or is closed. Closed wins. Titles from calendars marked
 * "School calendar" are read with looser phrases; others only with clearly school-only ones.
 */
export function schoolDayFromTitles(titles: string[], schoolTitles: string[] = []): SchoolDay {
  if (titles.some((t) => NO_SCHOOL_STRICT.test(t)) || schoolTitles.some((t) => NO_SCHOOL_STRICT.test(t) || NO_SCHOOL_LOOSE.test(t))) return "closed";
  if (titles.some((t) => EARLY_STRICT.test(t)) || schoolTitles.some((t) => EARLY_STRICT.test(t) || EARLY_LOOSE.test(t))) return "early";
  return null;
}

/** Which calendars the TV shows, in the order that decides their automatic colours. */
function hubSourcesWhere(householdId: string) {
  return { householdId, visibility: "SHARED" as const, showOnHub: true };
}

/**
 * The colour the TV uses for each calendar, by id, so pickers can show the same colour while none
 * has been picked. Calendars that aren't on the TV get the first palette colour.
 */
export async function hubColorsFor(householdId: string, ids: string[]): Promise<Record<string, string>> {
  const onTv = await prisma.calendarSource.findMany({
    where: hubSourcesWhere(householdId),
    orderBy: { createdAt: "asc" },
    select: { id: true, color: true },
  });
  const index = new Map(onTv.map((s, i) => [s.id, i]));
  const saved = new Map(onTv.map((s) => [s.id, s.color]));
  return Object.fromEntries(ids.map((id) => [id, calendarColor(saved.get(id) ?? "", index.get(id) ?? 0)]));
}

/** "6p", "10:30a": short enough for a month grid on a portrait TV. */
export function shortEventTime(start: Date, allDay: boolean, timeZone: string): string {
  if (allDay) return "";
  const d = DateTime.fromJSDate(start, { zone: "utc" }).setZone(timeZone);
  const h = d.hour % 12 || 12;
  return `${h}${d.minute ? `:${String(d.minute).padStart(2, "0")}` : ""}${d.hour < 12 ? "a" : "p"}`;
}

/**
 * Shared calendars marked "On TV", grouped by household day. Private calendars never reach the TV:
 * it hangs in a room anyone can walk through.
 */
export async function hubCalendarDays(
  householdId: string,
  timeZone: string,
  days: number,
  now = new Date(),
  opts: { fromWeekStart?: boolean } = {},
) {
  const sources = await prisma.calendarSource.findMany({
    where: hubSourcesWhere(householdId),
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true, color: true, hubKind: true },
  });
  const lunchIds = new Set(sources.filter((s) => s.hubKind === "lunch").map((s) => s.id));
  // Loose phrases ("Winter break", "Teacher workday") only count on calendars marked as the school's;
  // a lunch menu's titles are food and only get the strict "No school" check.
  const schoolIds = new Set(sources.filter((s) => s.hubKind === "school").map((s) => s.id));
  const colorOf = new Map(sources.map((s, i) => [s.id, calendarColor(s.color, i)]));
  const labelOf = new Map(sources.map((s) => [s.id, s.label]));
  const colorSetOf = new Map(sources.map((s) => [s.id, /^#[0-9a-fA-F]{6}$/.test(s.color)]));
  const todayStart = DateTime.fromJSDate(now, { zone: timeZone }).startOf("day");
  // Month grids start on the Sunday of this week (luxon weekdays: Monday 1 ... Sunday 7).
  const first = opts.fromWeekStart ? todayStart.minus({ days: todayStart.weekday % 7 }) : todayStart;
  const last = first.plus({ days });
  // Read the whole window in pages, so a busy month never loses its later days to a row limit.
  const rows: Awaited<ReturnType<typeof prisma.calendarEventCache.findMany>> = [];
  if (sources.length) {
    // Each page carries on after the last row's id. Ids never change (sync updates rows in place),
    // so a sync running meanwhile can't make a page repeat a row or skip one, even when it moves an
    // event's time. A row a sync adds part way through may wait for the next read.
    const PAGE = 2000;
    let after: string | null = null;
    for (;;) {
      const page: typeof rows = await prisma.calendarEventCache.findMany({
        where: {
          sourceId: { in: sources.map((s) => s.id) },
          startAt: { lt: last.toUTC().toJSDate() },
          endAt: { gt: first.toUTC().toJSDate() },
          ...(after ? { id: { gt: after } } : {}),
        },
        orderBy: { id: "asc" },
        take: PAGE,
      });
      rows.push(...page);
      const end = page[page.length - 1];
      if (!end || page.length < PAGE || rows.length >= 50_000) break;
      after = end.id;
    }
    rows.sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  // The same event on several calendars shows once (earliest-added calendar wins, for its colour).
  // Lunch menus and the school markers below still read every row.
  const order = new Map(sources.map((src, i) => [src.id, i]));
  const shown = new Set(
    dedupeEvents(
      rows
        .filter((r) => !lunchIds.has(r.sourceId))
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || (order.get(a.sourceId) ?? 0) - (order.get(b.sourceId) ?? 0)),
      timeZone,
    ).map((r) => r.id),
  );

  const out: HubDay[] = [];
  for (let i = 0; i < days; i++) {
    const dayStart = first.plus({ days: i });
    const dayEnd = dayStart.plus({ days: 1 });
    const onDay = rows.filter((r) => r.startAt < dayEnd.toUTC().toJSDate() && r.endAt > dayStart.toUTC().toJSDate());
    const lunchItems = onDay.filter((r) => lunchIds.has(r.sourceId)).map((r) => r.title.trim()).filter(Boolean);
    const events = onDay
      .filter((r) => shown.has(r.id))
      .map((r) => ({
        id: `${r.id}:${i}`,
        title: r.title,
        location: r.location,
        startAt: r.startAt.toISOString(),
        endAt: r.endAt.toISOString(),
        allDay: r.allDay,
        timeLabel: formatEventTimeInZone(r.startAt, r.endAt, r.allDay, timeZone),
        shortTime: r.startAt < dayStart.toUTC().toJSDate() ? "" : shortEventTime(r.startAt, r.allDay, timeZone),
        calendar: labelOf.get(r.sourceId) ?? "",
        color: colorOf.get(r.sourceId) ?? calendarColor("", 0),
        colorSet: colorSetOf.get(r.sourceId) ?? false,
      }))
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt.localeCompare(b.startAt));
    const offset = Math.round(dayStart.diff(todayStart, "days").days);
    out.push({
      date: dayStart.toISODate()!,
      label: offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : dayStart.toFormat("cccc"),
      dayOfMonth: dayStart.day,
      isToday: offset === 0,
      isPast: offset < 0,
      events,
      schoolMeals: lunchItems.length ? [{ meal: "Lunch", items: [...new Set(lunchItems)].join(", ") }] : [],
      school: schoolDayFromTitles(
        onDay.filter((r) => !schoolIds.has(r.sourceId)).map((r) => r.title),
        onDay.filter((r) => schoolIds.has(r.sourceId)).map((r) => r.title),
      ),
      dinner: null,
    });
  }
  return {
    days: out,
    calendars: sources.filter((s) => !lunchIds.has(s.id)).map((s) => ({ name: s.label, color: colorOf.get(s.id)! })),
  };
}

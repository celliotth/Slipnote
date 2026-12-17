import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";
import type { CalendarSource } from "@prisma/client";
import { fetchIcsBody } from "./ics-fetch";
import { parseIcsEventsInWindow } from "./ics-parse";
import type { GoogleTokenSecret, IcsSecret } from "./types";
import { encryptGoogleSecret, refreshGoogleAccessToken } from "./google-oauth";
import { zonedDayRange } from "./local-day";
import { fetchPublicLink, icsStatusMessage, MAX_FEED_BYTES, normalizeIcsUrl } from "./ics-fetch";
import { readCapped } from "@/lib/net/read-capped";
import { analyzeIcsFeed } from "./diagnose";

// The TV hub month grid starts on this week's Sunday and can run six weeks, so keep a week back
// and six weeks ahead in the cache.
const SYNC_LOOKBACK_DAYS = 7;
const SYNC_LOOKAHEAD_DAYS = 42;

function syncWindowForHousehold(timeZone: string, now = new Date()) {
  const start = DateTime.fromJSDate(now, { zone: timeZone })
    .minus({ days: SYNC_LOOKBACK_DAYS })
    .startOf("day")
    .toUTC()
    .toJSDate();
  const end = DateTime.fromJSDate(now, { zone: timeZone })
    .plus({ days: SYNC_LOOKAHEAD_DAYS })
    .endOf("day")
    .toUTC()
    .toJSDate();
  return { start, end };
}

async function upsertParsedEvents(
  sourceId: string,
  events: ReturnType<typeof parseIcsEventsInWindow>,
  windowStart: Date,
  windowEnd: Date,
) {
  await prisma.calendarEventCache.deleteMany({
    where: {
      sourceId,
      OR: [
        { endAt: { lt: windowStart } },
        { startAt: { gt: windowEnd } },
        // Inside the window but no longer in the feed: deleted or cancelled upstream.
        { externalUid: { notIn: events.map((e) => e.uid) } },
      ],
    },
  });
  for (const ev of events) {
    await prisma.calendarEventCache.upsert({
      where: {
        sourceId_externalUid: { sourceId, externalUid: ev.uid },
      },
      create: {
        sourceId,
        externalUid: ev.uid,
        title: ev.title,
        location: ev.location,
        startAt: ev.startAt,
        endAt: ev.endAt,
        allDay: ev.allDay,
      },
      update: {
        title: ev.title,
        location: ev.location,
        startAt: ev.startAt,
        endAt: ev.endAt,
        allDay: ev.allDay,
      },
    });
  }
}

async function syncIcsSource(source: CalendarSource, timeZone: string, now: Date) {
  const secret = JSON.parse(decryptAtRest(source.secretCiphertext)) as IcsSecret;
  const body = await fetchIcsBody(secret.url);
  const { start, end } = syncWindowForHousehold(timeZone, now);
  const events = parseIcsEventsInWindow(body, start, end, timeZone);
  await upsertParsedEvents(source.id, events, start, end);
}

/** A Google all-day date ("2026-12-13") as the start of that day in the household's time zone. */
export function googleDateToHouseholdStart(date: string, timeZone: string): Date {
  return DateTime.fromISO(date, { zone: timeZone }).startOf("day").toUTC().toJSDate();
}

/** Start and end of a Google event as stored in the cache. */
export function googleEventTimes(
  item: { start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string } },
  timeZone: string,
) {
  const allDay = Boolean(item.start?.date);
  // Google gives all-day events as dates with an exclusive end date. Store them like ICS all-day
  // events: midnight in the household's time zone, so they land on the right day there.
  const startAt = allDay
    ? googleDateToHouseholdStart(item.start!.date!, timeZone)
    : new Date(item.start?.dateTime ?? "");
  let endAt = allDay
    ? googleDateToHouseholdStart(item.end?.date ?? item.start!.date!, timeZone)
    : new Date(item.end?.dateTime ?? item.start?.dateTime ?? "");
  // Only an all-day event gets the one-day fallback. A timed event with no length (a reminder)
  // gets one minute, so it still shows on its own day (overlap checks need end > start) without
  // spilling into the next one.
  if (allDay && endAt <= startAt) endAt = DateTime.fromJSDate(startAt).plus({ days: 1 }).toJSDate();
  else if (!allDay && (Number.isNaN(endAt.getTime()) || endAt <= startAt)) endAt = new Date(startAt.getTime() + 60_000);
  return { allDay, startAt, endAt };
}

async function fetchGoogleEvents(secret: GoogleTokenSecret, timeMin: Date, timeMax: Date, timeZone: string) {
  const params = new URLSearchParams({
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    maxResults: "250",
  });
  type GoogleItem = {
    id: string;
    summary?: string;
    location?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  };
  const items: GoogleItem[] = [];
  // Follow nextPageToken so a busy calendar over the whole window isn't cut off at 250 events.
  // The cache is pruned to what comes back, so a cut-off or unreadable answer must fail instead.
  for (let page = 0; ; page++) {
    if (page >= 40) throw new Error("This calendar has too many events to read in one go");
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(secret.calendarId)}/events?${params}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${secret.accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    const parsed: unknown = await res.json().catch(() => null);
    const data = (parsed && typeof parsed === "object" ? parsed : {}) as {
      items?: GoogleItem[];
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data.error?.message ?? "Google Calendar API error");
    }
    // A good answer is an events list: items may be empty, or left out, for a quiet calendar.
    const kind = (parsed as { kind?: unknown } | null)?.kind;
    if (!parsed || typeof parsed !== "object" || (data.items !== undefined && !Array.isArray(data.items)) || (!Array.isArray(data.items) && kind !== "calendar#events")) {
      throw new Error("Google Calendar sent an answer SlipNote couldn't read");
    }
    items.push(...(data.items ?? []));
    if (!data.nextPageToken) break;
    params.set("pageToken", data.nextPageToken);
  }
  return items.map((item) => {
    const { allDay, startAt, endAt } = googleEventTimes(item, timeZone);
    return {
      uid: item.id,
      baseUid: item.id,
      title: item.summary ?? "(Event)",
      location: item.location ?? null,
      startAt,
      endAt,
      allDay,
    };
  });
}

async function syncGoogleSource(source: CalendarSource, timeZone: string, now: Date) {
  let secret = JSON.parse(decryptAtRest(source.secretCiphertext)) as GoogleTokenSecret;
  secret = await refreshGoogleAccessToken(secret);
  const { start, end } = syncWindowForHousehold(timeZone, now);
  const events = await fetchGoogleEvents(secret, start, end, timeZone);
  await upsertParsedEvents(source.id, events, start, end);
  const reencrypted = encryptGoogleSecret(secret);
  if (reencrypted !== source.secretCiphertext) {
    await prisma.calendarSource.update({
      where: { id: source.id },
      data: { secretCiphertext: reencrypted },
    });
  }
}

export async function syncCalendarSource(sourceId: string, now = new Date()): Promise<void> {
  const source = await prisma.calendarSource.findUnique({
    where: { id: sourceId },
    include: { user: { include: { household: true } } },
  });
  if (!source) return;
  // An uploaded calendar (a school's PDF) has nothing to fetch: its events were saved on upload.
  if (source.type === "UPLOAD") return;
  const timeZone = source.user.household.timeZone;
  try {
    if (source.type === "ICS") {
      await syncIcsSource(source, timeZone, now);
    } else {
      await syncGoogleSource(source, timeZone, now);
    }
    await prisma.calendarSource.update({
      where: { id: sourceId },
      data: { lastSyncAt: now, syncError: null },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    await prisma.calendarSource.update({
      where: { id: sourceId },
      data: { syncError: message.slice(0, 200) },
    });
  }
}

export async function syncAllCalendarSources(now = new Date()): Promise<number> {
  const sources = await prisma.calendarSource.findMany({ select: { id: true } });
  for (const s of sources) {
    await syncCalendarSource(s.id, now);
  }
  return sources.length;
}

export function encryptIcsSecret(url: string): string {
  const payload: IcsSecret = { url: normalizeIcsUrl(url) };
  return encryptAtRest(JSON.stringify(payload));
}

export { zonedDayRange, syncWindowForHousehold };

export interface CalendarTestResult {
  ok: boolean;
  headline: string;
  lines: string[];
  hint: string | null;
  upcoming: { title: string; when: string }[];
}

/** Fetch a calendar right now, say exactly what came back, and store what it found. */
export async function testCalendarSource(sourceId: string, userId: string, now = new Date()): Promise<CalendarTestResult | null> {
  const source = await prisma.calendarSource.findFirst({
    where: { id: sourceId, userId },
    include: { user: { include: { household: true } } },
  });
  if (!source) return null;
  const timeZone = source.user.household.timeZone;
  const lines: string[] = [];
  let hint: string | null = null;
  let upcoming: CalendarTestResult["upcoming"] = [];
  if (source.type === "UPLOAD") {
    const count = await prisma.calendarEventCache.count({ where: { sourceId } });
    return { ok: true, headline: `Read from an uploaded file: ${count} event${count === 1 ? "" : "s"}.`, lines: ["Nothing to download. Upload the file again to change it."], hint: null, upcoming };
  }

  if (source.type === "ICS") {
    const secret = JSON.parse(decryptAtRest(source.secretCiphertext)) as IcsSecret;
    try {
      const { res } = await fetchPublicLink(secret.url, "text/calendar,text/plain,*/*", AbortSignal.timeout(20_000));
      lines.push("The link is allowed.");
      lines.push(`The calendar server answered ${res.status}.`);
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        return { ok: false, headline: `Could not download the calendar (${res.status}).`, lines, hint: icsStatusMessage(res.status, secret.url), upcoming };
      }
      const data = await readCapped(res, MAX_FEED_BYTES);
      if (!data) return { ok: false, headline: "The calendar is too big (over 2 MB).", lines, hint: null, upcoming };
      const report = analyzeIcsFeed(data.toString("utf8"), timeZone, now);
      lines.push(report.looksLikeCalendar ? `Downloaded a calendar (${Math.max(1, Math.round(report.bytes / 1024))} KB) with ${report.eventsInFile} event${report.eventsInFile === 1 ? "" : "s"} in it.` : "Downloaded something, but it is not a calendar.");
      if (report.problem) return { ok: false, headline: report.problem, lines, hint: report.hint, upcoming: report.upcoming };
      upcoming = report.upcoming;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return {
        ok: false,
        headline: "Could not reach the calendar.",
        lines: [...lines, message],
        hint: /resolve|ENOTFOUND|fetch failed/i.test(message) ? "Slipnote needs internet access to download it. Check the server's connection and DNS." : null,
        upcoming,
      };
    }
  }

  await syncCalendarSource(sourceId, now);
  const fresh = await prisma.calendarSource.findUnique({ where: { id: sourceId }, select: { syncError: true } });
  if (fresh?.syncError) return { ok: false, headline: "Downloaded, but saving the events failed.", lines: [...lines, fresh.syncError], hint: null, upcoming };
  const { startUtc, endUtc } = zonedDayRange(timeZone, now);
  const [stored, today] = await Promise.all([
    prisma.calendarEventCache.count({ where: { sourceId, endAt: { gt: now } } }),
    prisma.calendarEventCache.count({ where: { sourceId, startAt: { lt: endUtc }, endAt: { gt: startUtc } } }),
  ]);
  lines.push(`Saved ${stored} upcoming event${stored === 1 ? "" : "s"} (the next three weeks). ${today} ${today === 1 ? "is" : "are"} today.`);
  if (stored === 0 && upcoming.length > 0) hint = "Events exist but they are more than three weeks away. They will appear as the date gets closer.";
  return {
    ok: true,
    headline: today > 0 ? `Working. ${today} event${today === 1 ? "" : "s"} today.` : "Working. Nothing is on today.",
    lines,
    hint,
    upcoming,
  };
}

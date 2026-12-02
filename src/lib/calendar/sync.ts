import { DateTime } from "luxon";
import { prisma } from "@/lib/db";
import { decryptAtRest, encryptAtRest } from "@/lib/crypto/secrets";
import type { CalendarSource } from "@prisma/client";
import { fetchIcsBody } from "./ics-fetch";
import { parseIcsEventsInWindow } from "./ics-parse";
import type { GoogleTokenSecret, IcsSecret } from "./types";
import { encryptGoogleSecret, refreshGoogleAccessToken } from "./google-oauth";
import { zonedDayRange } from "./local-day";

const SYNC_LOOKBACK_DAYS = 1;
const SYNC_LOOKAHEAD_DAYS = 21;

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
      OR: [{ endAt: { lt: windowStart } }, { startAt: { gt: windowEnd } }],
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

async function fetchGoogleEvents(secret: GoogleTokenSecret, timeMin: Date, timeMax: Date) {
  const params = new URLSearchParams({
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    maxResults: "250",
  });
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(secret.calendarId)}/events?${params}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${secret.accessToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message ?? "Google Calendar API error");
  }
  return (data.items ?? []).map((item) => {
    const allDay = Boolean(item.start?.date);
    const startAt = new Date(item.start?.dateTime ?? `${item.start?.date}T00:00:00Z`);
    const endAt = new Date(item.end?.dateTime ?? `${item.end?.date}T23:59:59Z`);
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
  const events = await fetchGoogleEvents(secret, start, end);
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
  const payload: IcsSecret = { url };
  return encryptAtRest(JSON.stringify(payload));
}

export { zonedDayRange, syncWindowForHousehold };
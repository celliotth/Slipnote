import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { decryptAtRest } from "@/lib/crypto/secrets";
import {
  encryptGoogleSecret,
  listGoogleCalendars,
  refreshGoogleAccessToken,
} from "@/lib/calendar/google-oauth";
import { syncCalendarSource } from "@/lib/calendar/sync";
import type { GoogleTokenSecret } from "@/lib/calendar/types";

type Params = { params: Promise<{ id: string }> };

async function loadGoogleSource(id: string, userId: string) {
  const source = await prisma.calendarSource.findFirst({ where: { id, userId, type: "GOOGLE" } });
  if (!source) return null;
  const secret = await refreshGoogleAccessToken(
    JSON.parse(decryptAtRest(source.secretCiphertext)) as GoogleTokenSecret,
  );
  return { source, secret };
}

/** Google calendar ids this person has already added ("primary" counts as the account's main one). */
async function addedCalendarIds(userId: string, calendars: { id: string; primary?: boolean }[]) {
  const mine = await prisma.calendarSource.findMany({
    where: { userId, type: "GOOGLE" },
    select: { secretCiphertext: true },
  });
  const added = new Set(
    mine.map((m) => {
      try {
        return (JSON.parse(decryptAtRest(m.secretCiphertext)) as GoogleTokenSecret).calendarId;
      } catch {
        return "";
      }
    }),
  );
  if (added.has("primary")) {
    const primary = calendars.find((c) => c.primary);
    if (primary) added.add(primary.id);
  }
  return added;
}

/** The calendars this connected Google account can see, and which are already added. */
export async function GET(_req: Request, { params }: Params) {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  try {
    const found = await loadGoogleSource(id, auth.session!.userId);
    if (!found) return jsonError("Not found", 404);
    const calendars = await listGoogleCalendars(found.secret);
    const added = await addedCalendarIds(auth.session!.userId, calendars);
    return jsonOk({ calendars: calendars.map((c) => ({ ...c, added: added.has(c.id) })) });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not list Google calendars", 502);
  }
}

const addSchema = z.object({
  calendarId: z.string().min(1).max(300),
  label: z.string().min(1).max(80),
  color: z.string().regex(/^(#[0-9a-fA-F]{6})?$/).optional(),
});

/** Add another calendar from the same Google account, reusing its sign-in. */
export async function POST(req: Request, { params }: Params) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await params;
  const parsed = addSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid calendar", 400);
  try {
    const found = await loadGoogleSource(id, auth.session!.userId);
    if (!found) return jsonError("Not found", 404);
    const calendars = await listGoogleCalendars(found.secret);
    if (!calendars.some((c) => c.id === parsed.data.calendarId)) {
      return jsonError("That calendar isn't in this Google account", 400);
    }
    if ((await addedCalendarIds(auth.session!.userId, calendars)).has(parsed.data.calendarId)) {
      return jsonError("That calendar is already added", 409);
    }
    const select = {
      id: true,
      label: true,
      type: true,
      visibility: true,
      lastSyncAt: true,
      syncError: true,
      color: true,
      showOnHub: true,
    } as const;
    const source = await prisma.calendarSource.create({
      data: {
        userId: auth.session!.userId,
        householdId: auth.session!.householdId,
        type: "GOOGLE",
        label: parsed.data.label,
        visibility: found.source.visibility,
        color: parsed.data.color ?? "",
        secretCiphertext: encryptGoogleSecret({ ...found.secret, calendarId: parsed.data.calendarId }),
      },
      select,
    });
    await syncCalendarSource(source.id).catch(() => undefined);
    // Answer with how the first sync went (its error or time), not the row as it was before it.
    const synced = await prisma.calendarSource.findUnique({ where: { id: source.id }, select }).catch(() => null);
    return jsonOk({ source: synced ?? source });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not add the calendar", 502);
  }
}

import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { hubColorsFor } from "@/lib/hub/calendar";
import { fetchIcsBody, TransientFeedError } from "@/lib/calendar/ics-fetch";
import { countUpcomingBySource } from "@/lib/calendar/today-query";
import { encryptIcsSecret, syncCalendarSource } from "@/lib/calendar/sync";
import { googleCalendarConfig } from "@/config/google-calendar";

const icsSchema = z.object({
  label: z.string().min(1).max(80),
  url: z.string().url(),
  visibility: z.enum(["SHARED", "PRIVATE"]).optional(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const sources = await prisma.calendarSource.findMany({
    where: { userId: auth.session!.userId },
    select: {
      id: true,
      label: true,
      type: true,
      visibility: true,
      lastSyncAt: true,
      syncError: true,
      createdAt: true,
      color: true,
      showOnHub: true,
      hubKind: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const [counts, tvColors] = await Promise.all([
    countUpcomingBySource(sources.map((x) => x.id)),
    hubColorsFor(auth.session!.householdId, sources.map((x) => x.id)),
  ]);
  return jsonOk({
    sources: sources.map((x) => ({ ...x, eventCount: counts[x.id] ?? 0, tvColor: tvColors[x.id] })),
    googleCalendarEnabled: googleCalendarConfig.enabled,
  });
}

const SOURCE_FIELDS = {
  id: true,
  label: true,
  type: true,
  visibility: true,
  lastSyncAt: true,
  syncError: true,
  color: true,
  showOnHub: true,
} as const;

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = icsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid calendar subscription", 400);

  // Download it once before saving, so a wrong link is explained now instead of sitting on the list with an error.
  // A server that is down or slow right now is not a wrong link: save it and let the next sync try again.
  try {
    await fetchIcsBody(parsed.data.url);
  } catch (e) {
    if (!(e instanceof TransientFeedError)) {
      return jsonError(e instanceof Error ? e.message : "Invalid URL", 400);
    }
  }

  const source = await prisma.calendarSource.create({
    data: {
      userId: auth.session!.userId,
      householdId: auth.session!.householdId,
      type: "ICS",
      label: parsed.data.label,
      visibility: parsed.data.visibility ?? "SHARED",
      secretCiphertext: encryptIcsSecret(parsed.data.url),
    },
    select: SOURCE_FIELDS,
  });

  await syncCalendarSource(source.id).catch(() => undefined);
  // Answer with how the first sync went (its error or time), not the row as it was before it.
  const synced = await prisma.calendarSource.findUnique({ where: { id: source.id }, select: SOURCE_FIELDS }).catch(() => null);
  return jsonOk({ source: synced ?? source });
}
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { DateTime } from "luxon";
import { googleDateToHouseholdStart } from "@/lib/calendar/sync";

// A real calendar date: "2026-02-30" has the right shape but no such day.
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => DateTime.fromISO(s, { zone: "utc" }).isValid);
const schema = z.object({
  label: z.string().trim().min(1).max(80),
  events: z
    .array(z.object({ start: day, end: day, title: z.string().trim().min(1).max(200) }))
    .min(1)
    .max(600),
});

const DAY_MS = 86_400_000;

/** Save the events the person kept from a school calendar PDF, as a calendar of their own. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Nothing to add.", 400);
  const { label, events } = parsed.data;
  for (const e of events) {
    const span = (Date.parse(`${e.end}T00:00:00Z`) - Date.parse(`${e.start}T00:00:00Z`)) / DAY_MS;
    if (!(span >= 0 && span <= 92)) return jsonError(`"${e.title}" has dates that don't make sense.`, 400);
  }
  const household = await prisma.household.findUnique({ where: { id: auth.session!.householdId }, select: { timeZone: true } });
  const timeZone = household?.timeZone ?? "UTC";

  const source = await prisma.$transaction(async (tx) => {
    const created = await tx.calendarSource.create({
      data: {
        userId: auth.session!.userId,
        householdId: auth.session!.householdId,
        type: "UPLOAD",
        label,
        visibility: "SHARED",
        // The school's calendar: breaks and half days mark the day on the TV.
        hubKind: "school",
        secretCiphertext: "",
        lastSyncAt: new Date(),
      },
      select: { id: true, label: true },
    });
    const seen = new Set<string>();
    const saved = await tx.calendarEventCache.createMany({
      data: events
        .map((e) => {
          const uid = `pdf-${e.start}-${e.end}-${createHash("sha1").update(e.title).digest("hex").slice(0, 10)}`;
          if (seen.has(uid)) return null;
          seen.add(uid);
          // All day, stored like other all-day events: midnight in the household's zone, end exclusive.
          const endNext = new Date(Date.parse(`${e.end}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
          return {
            sourceId: created.id,
            externalUid: uid,
            title: e.title,
            startAt: googleDateToHouseholdStart(e.start, timeZone),
            endAt: googleDateToHouseholdStart(endNext, timeZone),
            allDay: true,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    });
    return { ...created, saved: saved.count };
  });
  // Repeats in the list are stored once: report what was saved.
  return jsonOk({ source: { id: source.id, label: source.label }, count: source.saved });
}

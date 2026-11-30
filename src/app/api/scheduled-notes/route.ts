import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { createSurpriseNote } from "@/lib/surprise/service";
import type { SurpriseTemplateId } from "@slipnote/print-engine";

const createSchema = z.object({
  title: z.string().max(120).optional(),
  body: z.string().min(1).max(4000),
  template: z.enum(["love", "reminder", "shopping"]).default("love"),
  recurrence: z.enum(["ONCE", "YEARLY"]).default("ONCE"),
  scheduledAt: z.string().datetime().optional(),
  yearlyMonth: z.number().int().min(1).max(12).optional(),
  yearlyDay: z.number().int().min(1).max(31).optional(),
  triggerTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("09:00"),
  doPrint: z.boolean().default(true),
  doPush: z.boolean().default(false),
  recipientId: z.string().optional(),
  visibility: z.enum(["SHARED", "PRIVATE"]).default("SHARED"),
  surprise: z.boolean().optional(),
  surpriseTemplate: z.enum(["love", "gift", "sparkle", "birthday"]).optional(),
  surpriseTeaser: z.string().max(120).optional(),
  surpriseAccess: z.enum(["RECIPIENT_ONLY", "LINK_ANYONE"]).optional(),
  unlockAt: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  oneTimeView: z.boolean().optional(),
  photoBase64: z.string().max(2_500_000).optional(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;

  const notes = await prisma.scheduledNote.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "desc" },
    include: {
      recipient: { select: { id: true, name: true } },
      fires: { orderBy: { firedAt: "desc" }, take: 3 },
    },
  });

  return jsonOk({ notes });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid schedule", 400);

  if (parsed.data.recurrence === "ONCE" && !parsed.data.scheduledAt) {
    return jsonError("scheduledAt required for one-time", 400);
  }
  if (
    parsed.data.recurrence === "YEARLY" &&
    (parsed.data.yearlyMonth == null || parsed.data.yearlyDay == null)
  ) {
    return jsonError("yearlyMonth and yearlyDay required for yearly", 400);
  }

  if (parsed.data.recipientId) {
    const partner = await prisma.user.findFirst({
      where: { id: parsed.data.recipientId, householdId: auth.session!.householdId },
    });
    if (!partner) return jsonError("Invalid recipient", 400);
  }

  const note = await prisma.scheduledNote.create({
    data: {
      householdId: auth.session!.householdId,
      authorId: auth.session!.userId,
      title: parsed.data.title,
      body: parsed.data.body,
      template: parsed.data.template,
      recurrence: parsed.data.recurrence,
      scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      yearlyMonth: parsed.data.yearlyMonth,
      yearlyDay: parsed.data.yearlyDay,
      triggerTime: parsed.data.triggerTime,
      doPrint: parsed.data.doPrint,
      doPush: parsed.data.doPush,
      recipientId: parsed.data.recipientId,
      visibility: parsed.data.visibility,
    },
  });

  let surpriseId: string | null = null;
  if (parsed.data.surprise) {
    const unlockAt =
      parsed.data.unlockAt != null
        ? new Date(parsed.data.unlockAt)
        : note.scheduledAt ?? null;
    const created = await createSurpriseNote({
      householdId: auth.session!.householdId,
      senderId: auth.session!.userId,
      recipientId: parsed.data.recipientId,
      payload: {
        title: parsed.data.title,
        body: parsed.data.body,
        photoBase64: parsed.data.photoBase64,
      },
      template: (parsed.data.surpriseTemplate ?? "love") as SurpriseTemplateId,
      teaser: parsed.data.surpriseTeaser,
      accessMode: parsed.data.surpriseAccess,
      unlockAt,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      oneTimeView: parsed.data.oneTimeView,
      scheduledNoteId: note.id,
      printNow: false,
    });
    surpriseId = created.id;
  }

  return jsonOk({ note, surpriseId });
}
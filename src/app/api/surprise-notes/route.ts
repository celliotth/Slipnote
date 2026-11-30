import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { createSurpriseNote } from "@/lib/surprise/service";
import type { SurpriseTemplateId } from "@slipnote/print-engine";
import { parsePhotoBase64 } from "@/lib/image/photo-bitonal";
import sharp from "sharp";

const createSchema = z.object({
  title: z.string().max(120).optional(),
  body: z.string().min(1).max(8000),
  voiceTranscript: z.string().max(4000).optional(),
  photoBase64: z.string().max(2_500_000).optional(),
  imageBase64: z.string().max(3_500_000).optional(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  brightness: z.number().min(0.4).max(2).optional(),
  contrast: z.number().min(0.4).max(2).optional(),
  dither: z.enum(["floyd-steinberg", "atkinson"]).optional(),
  template: z.enum(["love", "gift", "sparkle", "birthday"]).default("love"),
  teaser: z.string().max(120).optional(),
  accessMode: z.enum(["RECIPIENT_ONLY", "LINK_ANYONE"]).default("LINK_ANYONE"),
  recipientId: z.string().optional(),
  unlockAt: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  oneTimeView: z.boolean().optional(),
  printNow: z.boolean().default(true),
});

export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;

  const notes = await prisma.surpriseNote.findMany({
    where: { senderId: auth.session!.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      teaser: true,
      template: true,
      accessMode: true,
      unlockAt: true,
      expiresAt: true,
      oneTimeView: true,
      openedAt: true,
      openCount: true,
      revokedAt: true,
      printedAt: true,
      createdAt: true,
      recipient: { select: { id: true, name: true } },
    },
  });

  return jsonOk({ notes });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid surprise", 400);

  if (parsed.data.recipientId) {
    const partner = await prisma.user.findFirst({
      where: { id: parsed.data.recipientId, householdId: auth.session!.householdId },
    });
    if (!partner) return jsonError("Invalid recipient", 400);
  }

  if (parsed.data.accessMode === "RECIPIENT_ONLY" && !parsed.data.recipientId) {
    return jsonError("recipientId required for recipient-only surprises", 400);
  }

  let photoBase64 = parsed.data.photoBase64;
  if (parsed.data.imageBase64) {
    const buf = parsePhotoBase64(parsed.data.imageBase64);
    const cleaned = await sharp(buf)
      .rotate(parsed.data.rotation ?? 0)
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    photoBase64 = cleaned.toString("base64");
  }

  const created = await createSurpriseNote({
    householdId: auth.session!.householdId,
    senderId: auth.session!.userId,
    recipientId: parsed.data.recipientId,
    payload: {
      title: parsed.data.title,
      body: parsed.data.body,
      voiceTranscript: parsed.data.voiceTranscript,
      photoBase64,
    },
    template: parsed.data.template as SurpriseTemplateId,
    teaser: parsed.data.teaser,
    accessMode: parsed.data.accessMode,
    unlockAt: parsed.data.unlockAt ? new Date(parsed.data.unlockAt) : null,
    expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
    oneTimeView: parsed.data.oneTimeView,
    printNow: parsed.data.printNow,
  });

  return jsonOk({
    surprise: {
      id: created.id,
      revealUrl: created.revealUrl,
      printed: created.printed,
    },
    plainToken: created.plainToken,
  });
}
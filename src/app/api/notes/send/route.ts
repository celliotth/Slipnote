import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { sendNoteToPartner } from "@/lib/notes/send-partner";
import { clientIpFromRequest } from "@/lib/presence/home-ip";
import { photoBase64ToBitonal } from "@/lib/image/photo-bitonal";
import { defaultColumnsForWidth } from "@slipnote/config";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { prisma } from "@/lib/db";

const schema = z.object({
  recipientId: z.string(),
  title: z.string().max(80).optional(),
  body: z.string().min(1).max(2000),
  template: z.enum(["love", "reminder", "shopping"]).default("love"),
  deliveryOverride: z.enum(["FORCE_PRINT", "PHONE_ONLY"]).optional(),
  photo: z
    .object({
      imageBase64: z.string().max(3_500_000),
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
      brightness: z.number().optional(),
      contrast: z.number().optional(),
      dither: z.enum(["floyd-steinberg", "atkinson"]).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid send", 400);

  const recipient = await prisma.user.findFirst({
    where: { id: parsed.data.recipientId, householdId: auth.session!.householdId },
  });
  if (!recipient) return jsonError("Recipient not in household", 400);
  if (recipient.id === auth.session!.userId) return jsonError("Choose your partner", 400);

  let photoImage = null as Awaited<ReturnType<typeof photoBase64ToBitonal>> | null;
  if (parsed.data.photo?.imageBase64) {
    const columns =
      (await resolvePrintColumns(auth.session!.householdId)) || defaultColumnsForWidth(80);
    photoImage = await photoBase64ToBitonal(parsed.data.photo.imageBase64, {
      maxWidthPx: Math.min(columns * 8, 384),
      rotation: parsed.data.photo.rotation,
      brightness: parsed.data.photo.brightness,
      contrast: parsed.data.photo.contrast,
      dither: parsed.data.photo.dither,
    });
  }

  try {
    const result = await sendNoteToPartner({
      householdId: auth.session!.householdId,
      senderId: auth.session!.userId,
      recipientId: parsed.data.recipientId,
      title: parsed.data.title,
      body: parsed.data.body,
      template: parsed.data.template,
      deliveryOverride: parsed.data.deliveryOverride,
      photoImage,
      requestIp: clientIpFromRequest(req),
    });
    return jsonOk(result);
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Send failed", 500);
  }
}

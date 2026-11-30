import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { photoBase64ToBitonal } from "@/lib/image/photo-bitonal";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { defaultColumnsForWidth } from "@slipnote/config";
import {
  formatNoteReceipt,
  formatQuickPrintReceipt,
  receiptToPreviewItems,
  type QuickPrintTemplateId,
} from "@slipnote/print-engine";

const cropSchema = z
  .object({
    left: z.number(),
    top: z.number(),
    width: z.number(),
    height: z.number(),
  })
  .optional();

const schema = z.object({
  imageBase64: z.string().min(1).max(3_500_000),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  crop: cropSchema,
  brightness: z.number().min(0.4).max(2).optional(),
  contrast: z.number().min(0.4).max(2).optional(),
  dither: z.enum(["floyd-steinberg", "atkinson"]).optional(),
  mode: z.enum(["note", "quick"]).optional(),
  template: z.enum(["love", "thinking", "reminder", "hug", "shopping"]).optional(),
  body: z.string().max(1200).optional(),
  title: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid photo", 400);

  const columns =
    (await resolvePrintColumns(auth.session!.householdId)) || defaultColumnsForWidth(80);
  const maxWidth = Math.min(columns * 8, 384);

  try {
    const bitonal = await photoBase64ToBitonal(parsed.data.imageBase64, {
      maxWidthPx: maxWidth,
      rotation: parsed.data.rotation,
      crop: parsed.data.crop,
      brightness: parsed.data.brightness,
      contrast: parsed.data.contrast,
      dither: parsed.data.dither,
    });

    const mode = parsed.data.mode ?? "note";
    const receipt =
      mode === "quick"
        ? formatQuickPrintReceipt({
            template: (parsed.data.template as QuickPrintTemplateId) ?? "thinking",
            body: parsed.data.body ?? "",
            columns,
            photoImage: bitonal,
          })
        : await formatNoteReceipt({
            template: (parsed.data.template as "love" | "reminder" | "shopping") ?? "love",
            title: parsed.data.title,
            body: parsed.data.body ?? "",
            columns,
            logoImage: bitonal,
          });

    return jsonOk({
      columns,
      previewItems: receiptToPreviewItems(receipt),
      receipt,
      bitonal: {
        widthPx: bitonal.widthPx,
        heightPx: bitonal.heightPx,
      },
    });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not process photo", 400);
  }
}
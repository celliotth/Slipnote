import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { buildAndEnqueueQuickPrint } from "@/lib/print/quick-print";
import { enqueueReceipt } from "@/lib/print/service";
import type { ReceiptBuildResult } from "@slipnote/print-engine";
import {
  formatQuickPrintReceipt,
  receiptToPreviewItems,
  type QuickPrintTemplateId,
} from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";

const templateSchema = z.enum(["love", "thinking", "reminder", "hug"]);

const postSchema = z.object({
  template: templateSchema,
  body: z.string().min(1).max(1200),
  subtitle: z.string().max(80).optional(),
  printerId: z.string().optional(),
  /** When false, returns receipt preview only (nothing queued). */
  enqueue: z.boolean().optional(),
  receipt: z
    .object({
      document: z.object({ blocks: z.array(z.unknown()), columns: z.number(), title: z.string() }),
      displayLines: z.array(z.string()),
      columns: z.number(),
      title: z.string(),
    })
    .optional(),
});

export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid quick print", 400);

  const columns =
    (await resolvePrintColumns(auth.session!.householdId, parsed.data.printerId)) ||
    defaultColumnsForWidth(80);
  const receipt = formatQuickPrintReceipt({
    template: parsed.data.template as QuickPrintTemplateId,
    body: parsed.data.body.trim(),
    subtitle: parsed.data.subtitle,
    columns,
  });

  if (parsed.data.receipt && parsed.data.enqueue !== false) {
    const jobId = await enqueueReceipt(
      auth.session!.householdId,
      parsed.data.printerId ?? null,
      `Quick · ${parsed.data.template}`,
      parsed.data.receipt as ReceiptBuildResult,
      { ephemeral: true },
    );
    return jsonOk({ jobId, ephemeral: true });
  }

  if (parsed.data.enqueue === false) {
    return jsonOk({
      columns,
      previewItems: receiptToPreviewItems(receipt),
      receipt,
      ephemeral: true,
    });
  }

  try {
    const jobId = await buildAndEnqueueQuickPrint({
      householdId: auth.session!.householdId,
      printerId: parsed.data.printerId,
      template: parsed.data.template as QuickPrintTemplateId,
      body: parsed.data.body,
      subtitle: parsed.data.subtitle,
    });
    return jsonOk({ jobId, ephemeral: true });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Print failed", 400);
  }
}
import { formatQuickPrintReceipt, type QuickPrintTemplateId } from "@slipnote/print-engine";
import { defaultColumnsForWidth } from "@slipnote/config";
import { quickPrintReceiptTitle } from "@/config/quick-print";
import { enqueueReceipt } from "./service";
import { prisma } from "@/lib/db";

const BODY_MAX = 1200;

export async function buildAndEnqueueQuickPrint(input: {
  householdId: string;
  printerId?: string | null;
  template: QuickPrintTemplateId;
  body: string;
  subtitle?: string | null;
}): Promise<string> {
  const trimmed = input.body.trim().slice(0, BODY_MAX);
  if (!trimmed) throw new Error("Message is required");

  const printer = input.printerId
    ? await prisma.printer.findFirst({
        where: { id: input.printerId, householdId: input.householdId, enabled: true },
      })
    : await prisma.printer.findFirst({
        where: { householdId: input.householdId, enabled: true },
        orderBy: { createdAt: "asc" },
      });
  const columns = printer?.columns ?? defaultColumnsForWidth(80);
  const receipt = formatQuickPrintReceipt({
    template: input.template,
    body: trimmed,
    subtitle: input.subtitle,
    columns,
  });
  const label = `Quick · ${quickPrintReceiptTitle(input.template)}`;
  return enqueueReceipt(
    input.householdId,
    printer?.id ?? input.printerId ?? null,
    label,
    receipt,
    { ephemeral: true },
  );
}
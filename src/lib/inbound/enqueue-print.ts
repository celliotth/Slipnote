import { formatQuickPrintReceipt } from "@slipnote/print-engine";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";

export async function inboundPrintMessage(householdId: string, body: string, label: string) {
  const columns = await resolvePrintColumns(householdId);
  const receipt = formatQuickPrintReceipt({
    template: "reminder",
    body: body.slice(0, 2000),
    columns,
    subtitle: label.slice(0, 40),
  });
  await enqueueReceipt(householdId, null, label, receipt, { ephemeral: true });
}
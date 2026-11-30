import { z } from "zod";
import { formatQuickPrintReceipt } from "@slipnote/print-engine";
import { jsonError, jsonOk } from "@/lib/api";
import { resolveGuestAuth } from "@/lib/guest/auth";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";

const schema = z.object({ body: z.string().min(1).max(500) });

export async function POST(req: Request) {
  const auth = await resolveGuestAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);
  if ("error" in auth) return jsonError("Rate limited", 429);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid body", 400);

  const columns = await resolvePrintColumns(auth.householdId);
  const receipt = formatQuickPrintReceipt({
    template: "reminder",
    body: parsed.data.body,
    columns,
    subtitle: "Guest",
  });
  const jobId = await enqueueReceipt(auth.householdId, null, "Guest print", receipt, { ephemeral: true });
  return jsonOk({ jobId });
}
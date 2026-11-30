import { z } from "zod";
import { formatQuickPrintReceipt } from "@slipnote/print-engine";
import { jsonError, jsonOk } from "@/lib/api";
import { resolveIntegrationAuth, scopeAllowed } from "@/lib/integrations/auth";
import { enqueueReceipt } from "@/lib/print/service";
import { resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";

const schema = z.object({
  body: z.string().min(1).max(2000),
  title: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  const auth = await resolveIntegrationAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);
  if (!scopeAllowed(auth.scopes, "print_note")) return jsonError("Forbidden", 403);
  if (inboundRateLimited(`api:${auth.tokenId}`, 60)) return jsonError("Rate limited", 429);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid body", 400);

  const columns = await resolvePrintColumns(auth.householdId);
  const receipt = formatQuickPrintReceipt({
    template: "reminder",
    body: parsed.data.body,
    columns,
    subtitle: parsed.data.title ?? null,
  });
  const jobId = await enqueueReceipt(auth.householdId, null, parsed.data.title ?? "Integration note", receipt);
  return jsonOk({ jobId });
}
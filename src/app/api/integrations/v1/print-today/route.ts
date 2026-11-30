import { jsonError, jsonOk } from "@/lib/api";
import { resolveIntegrationAuth, scopeAllowed } from "@/lib/integrations/auth";
import { buildTodaySlipForHousehold, resolvePrintColumns } from "@/lib/calendar/today-bundle";
import { enqueueReceipt } from "@/lib/print/service";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";

export async function POST(req: Request) {
  const auth = await resolveIntegrationAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);
  if (!scopeAllowed(auth.scopes, "print_today")) return jsonError("Forbidden", 403);
  if (inboundRateLimited(`api:${auth.tokenId}`, 30)) return jsonError("Rate limited", 429);

  const columns = await resolvePrintColumns(auth.householdId);
  const receipt = await buildTodaySlipForHousehold(auth.householdId, columns);
  const jobId = await enqueueReceipt(auth.householdId, null, "Today slip (integration)", receipt);
  return jsonOk({ jobId });
}
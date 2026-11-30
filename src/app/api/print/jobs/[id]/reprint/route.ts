import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { reprintExistingJob } from "@/lib/print/service";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const { id } = await ctx.params;
  const jobId = await reprintExistingJob(auth.session!.householdId, id);
  if (!jobId) return jsonError("Job not found or payload missing", 404);
  return jsonOk({ jobId });
}
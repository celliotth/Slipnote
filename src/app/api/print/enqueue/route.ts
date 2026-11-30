import { z } from "zod";
import { enqueueReceipt } from "@/lib/print/service";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import type { ReceiptBuildResult } from "@slipnote/print-engine";

const schema = z.object({
  label: z.string().min(1).max(120),
  printerId: z.string().optional(),
  receipt: z.object({
    document: z.object({
      blocks: z.array(z.unknown()),
      columns: z.number(),
      title: z.string(),
    }),
    displayLines: z.array(z.string()),
    columns: z.number(),
    title: z.string(),
  }),
});

/** Authenticated only — no public print endpoint. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid print job", 400);

  const jobId = await enqueueReceipt(
    auth.session!.householdId,
    parsed.data.printerId ?? null,
    parsed.data.label,
    parsed.data.receipt as ReceiptBuildResult,
  );
  return jsonOk({ jobId });
}